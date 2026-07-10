import type { URDFRobot } from 'urdf-loader';
import { MOVE_DURATION_MS } from './constants';

function easeInOutQuad(t: number): number {
  return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
}

/**
 * Animates the robot's joints from `from` to `to` over a duration scaled to
 * the size of the move (small jog nudges are snappy; long reaches ease in
 * and out). Uses a supersession token rather than a hard cancel: if a newer
 * animation starts for the same robot before this one finishes, this one
 * quietly stops updating rather than fighting it for control. That's what
 * keeps continuous jogging (joystick held, keyboard held) responsive
 * without queuing up a backlog of stale motions.
 */
const tokens = new WeakMap<URDFRobot, number>();
let nextToken = 1;

export function animateJointTransition(
  robot: URDFRobot,
  from: Record<string, number>,
  to: Record<string, number>,
  onFrame?: () => void,
): Promise<void> {
  const jointNames = Object.keys(to);
  const maxDelta = Math.max(...jointNames.map((n) => Math.abs((to[n] ?? 0) - (from[n] ?? 0))), 0);
  const duration = Math.min(
    MOVE_DURATION_MS.max,
    Math.max(MOVE_DURATION_MS.min, maxDelta * 500),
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
        robot.joints[name]?.setJointValue(a + (b - a) * eased);
      }
      robot.updateMatrixWorld(true);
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
