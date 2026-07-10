import { JointName } from "@/lib/urdf/jointNames";

/**
 * The arm's default "ready" pose — bent well inside the workspace rather
 * than dead straight up. All-zero joint angles put the tip exactly at the
 * 1.5m reach limit (a kinematic singularity): any lateral jog from there
 * immediately exceeds REACH_MAX and gets rejected by the safety gate before
 * the arm can move at all (see the fix in Scene3D's history).
 *
 * Single source of truth: Scene3D applies this on load, and the "resetHome"
 * command (commandBus.ts) returns to this exact same pose on demand — both
 * read from here so they can never drift apart.
 */
export const HOME_ANGLES: Partial<Record<JointName, number>> = {
  joint_2: -0.6,
  joint_3: 1.1,
  joint_5: -0.5,
};
