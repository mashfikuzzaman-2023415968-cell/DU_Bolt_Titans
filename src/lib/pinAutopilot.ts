import type { Vec3 } from './types';
import { HOVER_OFFSET_M, TOUCH_TOLERANCE_M } from './constants';

/**
 * Pure PIN-entry logic, kept out of the React component (PinEntryPanel.tsx)
 * so the sequencing math is unit-testable without mounting Three.js —
 * pattern studied from a teammate's (taeen) branch. armStore.ts's
 * resolveTargets() calls hoverTarget() for the exact same touch_key
 * waypoint it always has; this is a refactor for testability, not a
 * behavior change.
 */

// The test panel only has 6 physical keys, labeled 1-6 (key.config.json) —
// there is no 0, 7, 8, or 9 key to press, so a valid PIN is 6 characters
// each drawn from that same set.
export const PIN_PATTERN = /^[1-6]{6}$/;

export type ParsedPin = { ok: true; digits: string[] } | { ok: false; reason: string };

export function parsePin(raw: string): ParsedPin {
  if (!PIN_PATTERN.test(raw)) {
    return { ok: false, reason: 'PIN must be exactly 6 digits, each 1–6 (the test panel only has keys 1–6).' };
  }
  return { ok: true, digits: raw.split('') };
}

export function hoverTarget(key: Vec3): Vec3 {
  return { ...key, z: key.z + HOVER_OFFSET_M };
}

export function touchDistance(actual: Vec3, target: Vec3): number {
  return Math.sqrt((actual.x - target.x) ** 2 + (actual.y - target.y) ** 2 + (actual.z - target.z) ** 2);
}

export function isWithinTouchTolerance(actual: Vec3, target: Vec3): boolean {
  return touchDistance(actual, target) <= TOUCH_TOLERANCE_M;
}
