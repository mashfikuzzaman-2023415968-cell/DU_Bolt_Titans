// Joint names exactly as declared in public/6_dof_arm.urdf.
// NOTE: the file defines 7 actuated revolute joints, not 6 — the arm's own
// header comment calls it "6-DOF serial arm + 1-DOF stylus pitch (7 actuated
// joints total)". stylus_tip_frame is a *fixed* joint (not actuated) that
// defines the true tool-center-point (TCP) we read the end-effector pose from.
export const JOINT_NAMES = [
  "joint_1",
  "joint_2",
  "joint_3",
  "joint_4",
  "joint_5",
  "joint_6",
  "stylus_pitch",
] as const;

export type JointName = (typeof JOINT_NAMES)[number];

// The frame to read the end-effector pose from — NOT link_6 or stylus.
export const TCP_FRAME = "stylus_tip";

// Base frame all coordinates (URDF root + key.config.json) are expressed in.
export const BASE_FRAME = "base_link";
