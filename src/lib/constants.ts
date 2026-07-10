/** Task-defined success tolerance for a key touch, per the problem statement (±5mm). */
export const TOUCH_TOLERANCE_M = 0.005;

/** How far above a key the stylus hovers before descending to touch it. */
export const HOVER_OFFSET_M = 0.04;

/** Base duration for an animated move; scaled by distance, then clamped. */
export const MOVE_DURATION_MS = { min: 80, max: 900 };

/** Joystick/keyboard jog step size per tick, in meters. */
export const JOG_STEP_M = 0.015;

/** Default move distance for a voice command like "move up" with no stated magnitude. */
export const VOICE_MOVE_STEP_M = 0.03;

/**
 * All-zero joint angles put the arm in a singular, fully-outstretched
 * straight-up pose (z=1.497m — the sum of every link length) with almost
 * no reachable headroom left and a poor first impression for a demo. This
 * is a deliberately chosen "ready" position instead: comfortably inside
 * the workspace, overlooking the key panel area, with room to jog in every
 * direction. Used both as the initial pose on load and as the "home"
 * command's target.
 */
export const HOME_TARGET_M = { x: 0.4, y: 0, z: 0.35 };
