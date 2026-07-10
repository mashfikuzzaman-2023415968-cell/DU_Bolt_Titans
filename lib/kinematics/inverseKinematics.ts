import * as THREE from "three";
import { URDFRobot } from "urdf-loader";
import {
  IK_JOINTS,
  getJointAngles,
  setJointAngles,
  getEndEffectorPosition,
} from "./forwardKinematics";
import { clamp } from "./jointLimits";

/**
 * Damped Least Squares (DLS) numerical IK — chosen over CCD/FABRIK for
 * better-conditioned behavior near singularities (see ARCHITECTURE.md /
 * problem-understanding doc for the trade-off discussion).
 *
 * Rather than deriving an analytic Jacobian from DH parameters, the Jacobian
 * is built numerically via central finite differences using urdf-loader's
 * own forward kinematics (the exact same scene graph that gets rendered) —
 * this guarantees the solver can never drift out of sync with what's drawn
 * on screen.
 */

const MAX_ITERATIONS = 60;
const DAMPING = 0.12; // lambda; higher = more stable near singularities, slower convergence
const EPSILON = 1e-4; // finite-difference joint perturbation, radians
const TOLERANCE = 0.0005; // 0.5mm — tighter than the ±5mm touch spec, so a
// converged solve always comfortably satisfies the touch tolerance too.

/** Same tolerance, in mm, exported for UI display (log lines, dashboard). */
export const IK_TOLERANCE_MM = TOLERANCE * 1000;

export interface IKResult {
  angles: number[]; // radians, in IK_JOINTS order
  converged: boolean;
  error: number; // final distance to target, meters
  iterations: number;
}

export function solveIK(robot: URDFRobot, target: THREE.Vector3): IKResult {
  const n = IK_JOINTS.length;
  const limits = IK_JOINTS.map((name) => robot.joints[name].limit);

  let angles = getJointAngles(robot);

  const evaluate = (theta: number[]): THREE.Vector3 => {
    setJointAngles(robot, theta);
    return getEndEffectorPosition(robot).clone();
  };

  let currentPos = evaluate(angles);
  let error = currentPos.distanceTo(target);
  let iterations = 0;

  while (iterations < MAX_ITERATIONS && error > TOLERANCE) {
    // 3xN Jacobian, columns = d(position)/d(joint_j) via central differences
    const J: number[][] = [
      new Array(n).fill(0),
      new Array(n).fill(0),
      new Array(n).fill(0),
    ];

    for (let j = 0; j < n; j++) {
      const plus = angles.slice();
      plus[j] += EPSILON;
      const posPlus = evaluate(plus);

      const minus = angles.slice();
      minus[j] -= EPSILON;
      const posMinus = evaluate(minus);

      const d = posPlus.sub(posMinus).multiplyScalar(1 / (2 * EPSILON));
      J[0][j] = d.x;
      J[1][j] = d.y;
      J[2][j] = d.z;
    }

    // restore current pose after perturbation probing
    evaluate(angles);

    const dx = [target.x - currentPos.x, target.y - currentPos.y, target.z - currentPos.z];

    // Damped least squares: deltaTheta = J^T (J J^T + lambda^2 I)^-1 dx
    const JJt = multiply3xN_Nx3(J, J); // 3x3
    for (let i = 0; i < 3; i++) JJt[i][i] += DAMPING * DAMPING;
    const JJtInv = invert3x3(JJt);
    const temp = multiply3x3Vec3(JJtInv, dx); // 3-vector
    const deltaTheta = multiplyNx3_3(J, temp); // n-vector

    for (let j = 0; j < n; j++) {
      angles[j] = clamp(angles[j] + deltaTheta[j], limits[j].lower, limits[j].upper);
    }

    currentPos = evaluate(angles);
    error = currentPos.distanceTo(target);
    iterations++;
  }

  return { angles, converged: error <= TOLERANCE, error, iterations };
}

// ---- minimal 3x3 / 3xN linear algebra (no external dep for 3 rows) ----

function multiply3xN_Nx3(A: number[][], B: number[][]): number[][] {
  // A is 3xN, B is 3xN -> computes A * B^T = 3x3
  const n = A[0].length;
  const result: number[][] = [
    [0, 0, 0],
    [0, 0, 0],
    [0, 0, 0],
  ];
  for (let i = 0; i < 3; i++) {
    for (let k = 0; k < 3; k++) {
      let sum = 0;
      for (let j = 0; j < n; j++) sum += A[i][j] * B[k][j];
      result[i][k] = sum;
    }
  }
  return result;
}

function multiplyNx3_3(A: number[][], v: number[]): number[] {
  // A is 3xN; computes A^T * v -> N-vector
  const n = A[0].length;
  const result = new Array(n).fill(0);
  for (let j = 0; j < n; j++) {
    result[j] = A[0][j] * v[0] + A[1][j] * v[1] + A[2][j] * v[2];
  }
  return result;
}

function multiply3x3Vec3(M: number[][], v: number[]): number[] {
  return [
    M[0][0] * v[0] + M[0][1] * v[1] + M[0][2] * v[2],
    M[1][0] * v[0] + M[1][1] * v[1] + M[1][2] * v[2],
    M[2][0] * v[0] + M[2][1] * v[1] + M[2][2] * v[2],
  ];
}

function invert3x3(m: number[][]): number[][] {
  const [a, b, c] = m[0];
  const [d, e, f] = m[1];
  const [g, h, i] = m[2];

  const A = e * i - f * h;
  const B = -(d * i - f * g);
  const C = d * h - e * g;
  const D = -(b * i - c * h);
  const E = a * i - c * g;
  const F = -(a * h - b * g);
  const G = b * f - c * e;
  const H = -(a * f - c * d);
  const I = a * e - b * d;

  let det = a * A + b * B + c * C;
  if (Math.abs(det) < 1e-12) det = 1e-12; // guard against singular config

  const invDet = 1 / det;
  return [
    [A * invDet, D * invDet, G * invDet],
    [B * invDet, E * invDet, H * invDet],
    [C * invDet, F * invDet, I * invDet],
  ];
}
