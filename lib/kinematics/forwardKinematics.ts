import * as THREE from "three";
import { URDFRobot } from "urdf-loader";
import { JOINT_NAMES, JointName, TCP_FRAME } from "@/lib/urdf/jointNames";

/**
 * The 6 joints IK solves for. `stylus_pitch` (the arm's 7th, redundant joint
 * for a position-only task — see ARCHITECTURE.md / problem-understanding doc)
 * is deliberately excluded here: it's held at a fixed value elsewhere
 * (perpendicular to the panel, along key.config.json's approach_axis) rather
 * than solved, which resolves the redundancy without extra IK complexity.
 */
export const IK_JOINTS = JOINT_NAMES.filter(
  (name): name is Exclude<JointName, "stylus_pitch"> => name !== "stylus_pitch",
);

export function getJointAngles(robot: URDFRobot): number[] {
  return IK_JOINTS.map((name) => (robot.joints[name]?.angle as number) ?? 0);
}

export function setJointAngles(robot: URDFRobot, angles: number[]) {
  IK_JOINTS.forEach((name, i) => robot.setJointValue(name, angles[i]));
}

const worldPos = new THREE.Vector3();

/**
 * Ground-truth forward kinematics: rather than re-deriving DH parameters by
 * hand, we let urdf-loader's own scene graph (which is already what's
 * rendered) compute the stylus_tip's position, then express it in the
 * robot's own root frame (== base_link == the frame key.config.json uses).
 * This guarantees the IK solver, the safety gate, and the renderer can never
 * disagree about where the tip actually is — and it's immune to any purely
 * cosmetic parent transform (e.g. the Y-up display rotation in Scene3D).
 */
export function getEndEffectorPosition(robot: URDFRobot): THREE.Vector3 {
  const frame = robot.frames[TCP_FRAME] ?? robot.links[TCP_FRAME];
  if (!frame) {
    throw new Error(`TCP frame "${TCP_FRAME}" not found on robot`);
  }
  frame.updateWorldMatrix(true, false);
  frame.getWorldPosition(worldPos);
  return robot.worldToLocal(worldPos.clone());
}
