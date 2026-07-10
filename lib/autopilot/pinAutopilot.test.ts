import { describe, expect, it } from "vitest";
import {
  parsePin,
  approachTarget,
  touchDistance,
  isWithinTouchTolerance,
  APPROACH_CLEARANCE_M,
  TOUCH_TOLERANCE_M,
} from "./pinAutopilot";

describe("parsePin", () => {
  it("accepts a valid 6-digit PIN using only keys 1-6", () => {
    const result = parsePin("135246");
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.digits).toEqual(["1", "3", "5", "2", "4", "6"]);
  });

  it("rejects a PIN with the wrong length", () => {
    const result = parsePin("12345");
    expect(result.ok).toBe(false);
  });

  it("rejects a PIN containing a digit with no matching key (e.g. 0, 7-9)", () => {
    expect(parsePin("123450").ok).toBe(false);
    expect(parsePin("123478").ok).toBe(false);
  });

  it("rejects non-digit input", () => {
    expect(parsePin("12a456").ok).toBe(false);
  });
});

describe("approachTarget", () => {
  it("offsets only z, by the approach clearance, above the key", () => {
    const key = { x: 0.5, y: -0.05, z: 0.05 };
    const approach = approachTarget(key);
    expect(approach.x).toBe(key.x);
    expect(approach.y).toBe(key.y);
    expect(approach.z).toBeCloseTo(key.z + APPROACH_CLEARANCE_M, 10);
  });
});

describe("touch tolerance", () => {
  const target = { x: 0.5, y: 0.05, z: 0.05 };

  it("passes when the stylus lands exactly on target", () => {
    expect(isWithinTouchTolerance(target, target)).toBe(true);
    expect(touchDistance(target, target)).toBe(0);
  });

  it("passes just inside the +/-5mm tolerance", () => {
    const actual = { ...target, z: target.z + TOUCH_TOLERANCE_M * 0.99 };
    expect(isWithinTouchTolerance(actual, target)).toBe(true);
  });

  it("fails just outside the +/-5mm tolerance", () => {
    const actual = { ...target, z: target.z + TOUCH_TOLERANCE_M * 1.5 };
    expect(isWithinTouchTolerance(actual, target)).toBe(false);
  });

  it("measures distance in 3D, not just along one axis", () => {
    // 3-4-5 triangle scaled down: dx=0.0024, dy=0.0032 -> distance 0.004 (inside tolerance)
    const actual = { x: target.x + 0.0024, y: target.y + 0.0032, z: target.z };
    expect(touchDistance(actual, target)).toBeCloseTo(0.004, 10);
    expect(isWithinTouchTolerance(actual, target)).toBe(true);
  });
});
