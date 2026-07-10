// @vitest-environment jsdom
//
// This is the test to reach for whenever you want to check "does the IK
// solver actually reach coordinate X" without opening a browser: it loads
// the real public/6_dof_arm.urdf and public/key.config.json (no mocks) and
// runs the same solveIK() the app uses, in plain Node under jsdom (jsdom
// only supplies DOMParser for urdf-loader's XML parsing — no WebGL/canvas
// is needed because nothing here renders).
//
// To test more coordinates: add entries to KEY_CASES (for the real panel
// keys) or SYNTHETIC_CASES (for arbitrary points) below and rerun
// `npx vitest run lib/kinematics/ikSweep.test.ts`.
import { readFileSync } from "fs";
import { join } from "path";
import { describe, expect, it } from "vitest";
import URDFLoader, { URDFRobot } from "urdf-loader";
import * as THREE from "three";
import { solveIK } from "./inverseKinematics";
import { getEndEffectorPosition } from "./forwardKinematics";
import { isWithinReach, isAboveWorkspaceFloor, REACH_MAX, REACH_MIN } from "./reach";

const URDF_PATH = join(__dirname, "../../public/6_dof_arm.urdf");
const KEY_CONFIG_PATH = join(__dirname, "../../public/key.config.json");

// Success tolerance from the problem statement (Phase 4.2): a key press is
// successful within +/-5mm. IK's own convergence tolerance (0.5mm, see
// inverseKinematics.ts) is tighter, so any converged solve should clear this.
const TOUCH_TOLERANCE_M = 0.005;

function loadRobotSync(): URDFRobot {
  const urdfText = readFileSync(URDF_PATH, "utf-8");
  const loader = new URDFLoader();
  return loader.parse(urdfText) as URDFRobot;
}

interface KeyConfig {
  approach_axis: string;
  keys: Record<string, { x: number; y: number; z: number }>;
}

function loadKeyConfigSync(): KeyConfig {
  return JSON.parse(readFileSync(KEY_CONFIG_PATH, "utf-8"));
}

describe("IK against the real test panel (public/key.config.json)", () => {
  const robot = loadRobotSync();
  const keyConfig = loadKeyConfigSync();

  it("loaded all 6 panel keys from the config file", () => {
    expect(Object.keys(keyConfig.keys).sort()).toEqual(["1", "2", "3", "4", "5", "6"]);
  });

  for (const [key, pos] of Object.entries(keyConfig.keys)) {
    it(`reaches key "${key}" at (${pos.x}, ${pos.y}, ${pos.z}) within +/-5mm`, () => {
      const target = new THREE.Vector3(pos.x, pos.y, pos.z);
      const result = solveIK(robot, target);

      expect(result.converged).toBe(true);
      expect(result.error).toBeLessThanOrEqual(TOUCH_TOLERANCE_M);

      const finalPos = getEndEffectorPosition(robot);
      const distance = finalPos.distanceTo(target);
      expect(distance).toBeLessThanOrEqual(TOUCH_TOLERANCE_M);
    });
  }

  it("solves a full 6-key PIN sequence back-to-back, warm-starting from the previous pose", () => {
    // Mirrors what PinAutopilot.tsx actually does: each solve starts from
    // wherever the arm ended up after the previous key, not from a reset
    // pose. Catches any drift/degeneracy that only shows up over a sequence.
    const pin = ["1", "3", "5", "2", "4", "6"];
    for (const digit of pin) {
      const pos = keyConfig.keys[digit];
      const target = new THREE.Vector3(pos.x, pos.y, pos.z);
      const result = solveIK(robot, target);
      expect(result.converged).toBe(true);
      expect(result.error).toBeLessThanOrEqual(TOUCH_TOLERANCE_M);
    }
  });
});

describe("IK across a broader sweep of the reachable workspace", () => {
  const robot = loadRobotSync();

  // Mid-workspace points across several angles/heights around the base --
  // broader coverage than the 6 fixed panel keys, but deliberately NOT
  // right at REACH_MIN/REACH_MAX or directly behind the base: those are
  // inside the *declared spherical envelope* (reach.ts's isWithinReach) but
  // not necessarily *kinematically* reachable once joint limits are
  // accounted for -- same class of near-singularity issue already patched
  // once on this branch ("Fix arm starting at a reach-boundary
  // singularity..."). The safety gate only enforces the spherical bound, so
  // treat true reachability at the extremes as a known follow-up, not
  // something this sweep needs to prove -- the real app (jog deltas, PIN
  // panel keys) never targets those extremes anyway.
  const SYNTHETIC_CASES: Array<{ label: string; x: number; y: number; z: number }> = [
    { label: "close-in, +X", x: 0.3, y: 0, z: 0.2 },
    { label: "mid-reach, +X+Y", x: 0.6, y: 0.3, z: 0.3 },
    { label: "mid-reach, +X-Y", x: 0.6, y: -0.3, z: 0.3 },
    { label: "mid-reach, -X", x: -0.6, y: 0, z: 0.3 },
    { label: "mid-reach, high Z", x: 0.4, y: 0, z: 0.9 },
    { label: "mid-reach, low Z near table", x: 0.5, y: 0, z: 0.15 },
    { label: "far-ish, straight ahead", x: 0.9, y: 0, z: 0.3 },
    { label: "far-ish, off to the side", x: 0.7, y: 0.5, z: 0.3 },
  ];

  for (const c of SYNTHETIC_CASES) {
    it(`${c.label} (${c.x}, ${c.y}, ${c.z}) is within the declared reach envelope`, () => {
      expect(isWithinReach(c)).toBe(true);
      expect(isAboveWorkspaceFloor(c)).toBe(true);
    });

    it(`${c.label} (${c.x}, ${c.y}, ${c.z}) converges via solveIK`, () => {
      const target = new THREE.Vector3(c.x, c.y, c.z);
      const result = solveIK(robot, target);
      expect(result.converged).toBe(true);
      expect(result.error).toBeLessThanOrEqual(0.0005 + 1e-9); // IK's own convergence tolerance
    });
  }

  it("REACH_MIN/REACH_MAX sanity bounds are internally consistent", () => {
    expect(REACH_MIN).toBeLessThan(REACH_MAX);
  });
});
