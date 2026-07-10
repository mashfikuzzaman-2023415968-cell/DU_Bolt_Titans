import { URDFRobot } from "urdf-loader";

/**
 * Studied from a teammate's (Sara's) branch, which reached noticeably
 * smoother, more confident-looking arm motion than our instant joint-snap.
 * The fix isn't in the IK — it's that nothing here ever set joints straight
 * to the solved pose. Every move (jog tick, moveTo, touchKey, resetHome,
 * single-joint rotate) eases from wherever the arm currently is to the
 * target over a duration scaled to how far it's travelling.
 *
 * Supersession is via a token, not a hard cancel: if a newer command starts
 * animating the same robot before this one finishes, this one just quietly
 * stops updating rather than fighting for control. That's what keeps held
 * jog input (joystick drag, keyboard hold) responsive instead of queuing a
 * backlog of stale motions that finish playing out after the user let go.
 */

function easeInOutQuad(t: number): number {
  return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
}

export const MOVE_DURATION_MS = { min: 70, max: 650 };

const tokens = new WeakMap<URDFRobot, number>();
let nextToken = 1;

export function animateJointTransition(
  robot: URDFRobot,
  from: Record<string, number>,
  to: Record<string, number>,
  onFrame?: () => void,
): Promise<void> {
  const jointNames = Object.keys(to);
  const maxDelta = Math.max(
    ...jointNames.map((n) => Math.abs((to[n] ?? 0) - (from[n] ?? 0))),
    0,
  );
  const duration = Math.min(
    MOVE_DURATION_MS.max,
    Math.max(MOVE_DURATION_MS.min, maxDelta * 380),
  );

  const myToken = nextToken++;
  tokens.set(robot, myToken);

  return new Promise((resolve) => {
    const start = performance.now();

    function step(now: number) {
      if (tokens.get(robot) !== myToken) {
        // A newer command superseded this animation; yield silently.
        resolve();
        return;
      }
      const t = Math.min(1, (now - start) / duration);
      const eased = easeInOutQuad(t);
      for (const name of jointNames) {
        const a = from[name] ?? 0;
        const b = to[name] ?? 0;
        robot.setJointValue(name, a + (b - a) * eased);
      }
      onFrame?.();

      if (t < 1) {
        requestAnimationFrame(step);
      } else {
        resolve();
      }
    }

    requestAnimationFrame(step);
  });
}
