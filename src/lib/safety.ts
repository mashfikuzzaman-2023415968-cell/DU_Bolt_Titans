import type { Vec3 } from './types';

/**
 * Deterministic pre-flight check every resolved target position passes
 * through before an IK solve is even attempted. This is coarse on purpose —
 * a simple bounding-sphere-plus-floor heuristic, not a precise reachability
 * map (that would require sampling the actual joint-limited workspace,
 * which isn't worth the build time for a bounds sanity check). The
 * authoritative accept/reject signal is still whether the IK solver
 * actually converges within tolerance; this function exists to reject
 * obviously-nonsense targets (e.g. behind the base, underground, or far
 * outside the arm's reach) cheaply, before spending solver iterations on
 * them, and to give a fast, human-readable rejection reason.
 *
 * This same function gates all six command sources — dashboard, joystick,
 * keyboard, voice, autopilot, and (if built) the agentic layer. None of
 * them are allowed to call the IK solver without going through here first.
 */
export const WORKSPACE_BOUNDS = {
  // Center at base_link's own origin (same frame as key.config.json) so
  // this bound composes directly with the rest of the pipeline's math.
  center: { x: 0, y: 0, z: 0 } as Vec3,
  // Sum of link lengths from base_link to the stylus tip is 1.497m (the
  // fully-outstretched-vertical pose) — that's a hard upper bound on reach
  // regardless of configuration, so max radius must be >= that. 1.55m
  // gives a small margin without meaningfully weakening the sanity check.
  minRadius: 0.12,
  maxRadius: 1.55,
  minZ: -0.05,
};

export interface BoundsCheckResult {
  ok: boolean;
  reason?: string;
}

export function checkWorkspaceBounds(target: Vec3): BoundsCheckResult {
  if (![target.x, target.y, target.z].every(Number.isFinite)) {
    return { ok: false, reason: 'Target contains a non-finite coordinate.' };
  }
  const { center, minRadius, maxRadius, minZ } = WORKSPACE_BOUNDS;
  const dx = target.x - center.x;
  const dy = target.y - center.y;
  const dz = target.z - center.z;
  const r = Math.sqrt(dx * dx + dy * dy + dz * dz);

  if (target.z < minZ) {
    return { ok: false, reason: `Target z=${target.z.toFixed(3)}m is below the floor plane (min ${minZ}m).` };
  }
  if (r > maxRadius) {
    return { ok: false, reason: `Target is ${r.toFixed(3)}m from base — outside max reach (${maxRadius}m).` };
  }
  if (r < minRadius) {
    return { ok: false, reason: `Target is ${r.toFixed(3)}m from base — inside the no-go zone around the base (${minRadius}m).` };
  }
  return { ok: true };
}
