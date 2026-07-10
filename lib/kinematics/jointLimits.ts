import { URDFRobot } from "urdf-loader";
import { JointName } from "@/lib/urdf/jointNames";

export interface JointLimit {
  lower: number;
  upper: number;
}

/**
 * Per-joint bounds read directly from the loaded URDF (robot.joints[name].limit),
 * not hardcoded — the URDF is the single source of truth for what's physically
 * valid, matching the values documented in the problem-understanding doc's
 * Section 4.1 joint table.
 */
export function getJointLimits(robot: URDFRobot): Record<JointName, JointLimit> {
  const limits = {} as Record<JointName, JointLimit>;
  for (const name of Object.keys(robot.joints) as JointName[]) {
    const joint = robot.joints[name];
    limits[name] = { lower: joint.limit.lower, upper: joint.limit.upper };
  }
  return limits;
}

export function clamp(value: number, lower: number, upper: number): number {
  return Math.min(upper, Math.max(lower, value));
}

export function clampToJointLimit(
  robot: URDFRobot,
  name: JointName,
  value: number,
): number {
  const joint = robot.joints[name];
  if (!joint) return value;
  return clamp(value, joint.limit.lower, joint.limit.upper);
}
