import { z } from "zod";
import { Vec3Like } from "@/lib/kinematics/reach";

/**
 * Phase 4 — pure PIN-entry logic, kept out of the React component so the
 * sequencing math (approach offset, tolerance check) is unit-testable
 * without mounting Three.js. The component (components/PinAutopilot.tsx)
 * is the only thing that actually calls dispatchCommand.
 */

// The test panel only has 6 physical keys, labeled 1-6 (key.config.json) —
// there is no 0, 7, 8, or 9 key to press, so a valid PIN is 6 characters
// each drawn from that same set.
export const PIN_KEY_PATTERN = /^[1-6]{6}$/;

export const PinSchema = z
  .string()
  .regex(
    PIN_KEY_PATTERN,
    "PIN must be exactly 6 digits, each 1-6 (the test panel only has keys 1-6)",
  );

export type ParsedPin =
  | { ok: true; digits: string[] }
  | { ok: false; reason: string };

export function parsePin(raw: string): ParsedPin {
  const result = PinSchema.safeParse(raw);
  if (!result.success) {
    return { ok: false, reason: result.error.issues[0]?.message ?? "invalid PIN" };
  }
  return { ok: true, digits: result.data.split("") };
}

// Clearance the stylus retreats to / approaches from above each key, along
// key.config.json's approach_axis ("-z" -> keys are pressed from directly
// above). Comfortably clears the panel while staying well within reach.
export const APPROACH_CLEARANCE_M = 0.04;

// Matches the problem statement's explicit success tolerance (Phase 4.2).
// The IK solver's own convergence tolerance (0.5mm, see inverseKinematics.ts)
// is tighter than this, so a converged solve should always land well inside
// it — this check is what actually enforces the spec, not just IK success.
export const TOUCH_TOLERANCE_M = 0.005;

export function approachTarget(key: Vec3Like): Vec3Like {
  return { x: key.x, y: key.y, z: key.z + APPROACH_CLEARANCE_M };
}

export function touchDistance(actual: Vec3Like, target: Vec3Like): number {
  return Math.sqrt(
    (actual.x - target.x) ** 2 + (actual.y - target.y) ** 2 + (actual.z - target.z) ** 2,
  );
}

export function isWithinTouchTolerance(actual: Vec3Like, target: Vec3Like): boolean {
  return touchDistance(actual, target) <= TOUCH_TOLERANCE_M;
}
