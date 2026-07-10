/**
 * Reach envelope, computed by hand from the URDF's link offsets in the
 * problem-understanding doc (Section 4.1):
 *   0.060 (base) + 0.250 (L1) + 0.250 (L2) + 0.250 (L3)
 * + 0.150 (L4) + 0.250 (L5) + 0.150 (L6) + 0.137 (stylus tip) = 1.497 m
 * This is the outer bound only reachable at full straight-line extension —
 * a safe, slightly conservative upper bound for the safety gate's
 * reachability check.
 */
// Small margin above the exact 1.497m theoretical max (see comment above) to
// absorb floating-point noise right at the boundary — this is a numerical
// safety margin, not a relaxation of the real physical limit.
export const REACH_MAX = 1.5;

// Guards against degenerate targets essentially on top of the base origin
// (numerically unstable for the IK Jacobian, physically meaningless anyway).
export const REACH_MIN = 0.02;

// Workspace floor bound: the key panel sits at z=0.05 (key.config.json);
// allow a little clearance below that for the ±5mm touch tolerance and the
// "downward touch" motion, but reject anything trying to drive the stylus
// well below the table.
export const TABLE_Z_MIN = -0.05;

export interface Vec3Like {
  x: number;
  y: number;
  z: number;
}

export function distanceFromBase(target: Vec3Like): number {
  return Math.sqrt(target.x ** 2 + target.y ** 2 + target.z ** 2);
}

export function isWithinReach(target: Vec3Like): boolean {
  const d = distanceFromBase(target);
  return d >= REACH_MIN && d <= REACH_MAX;
}

export function isAboveWorkspaceFloor(target: Vec3Like): boolean {
  return target.z >= TABLE_Z_MIN;
}

export function isFiniteVec3(v: Vec3Like): boolean {
  return Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z);
}
