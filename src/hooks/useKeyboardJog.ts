import { useEffect, useRef } from 'react';
import { useArmStore } from '../store/armStore';
import { JOG_STEP_M } from '../lib/constants';

const MOVE_KEYS: Record<string, { x: number; y: number; z: number }> = {
  ArrowUp: { x: JOG_STEP_M, y: 0, z: 0 },
  w: { x: JOG_STEP_M, y: 0, z: 0 },
  ArrowDown: { x: -JOG_STEP_M, y: 0, z: 0 },
  s: { x: -JOG_STEP_M, y: 0, z: 0 },
  ArrowLeft: { x: 0, y: -JOG_STEP_M, z: 0 },
  a: { x: 0, y: -JOG_STEP_M, z: 0 },
  ArrowRight: { x: 0, y: JOG_STEP_M, z: 0 },
  d: { x: 0, y: JOG_STEP_M, z: 0 },
  q: { x: 0, y: 0, z: JOG_STEP_M },
  e: { x: 0, y: 0, z: -JOG_STEP_M },
};

const ROTATE_KEYS: Record<string, number> = {
  '[': -0.05,
  ']': 0.05,
};

const TICK_MS = 90;

/**
 * Keyboard is a second, independent way to trigger the exact same
 * move_delta / rotate_joint commands the joystick sends — same
 * store.executeCommand pipeline, same safety gate, different input source.
 * Held keys are polled on a fixed interval rather than reacting to each
 * keydown event so that holding two keys (e.g. Up+Right) jogs diagonally
 * in one combined command per tick, matching how the joystick already
 * behaves.
 */
export function useKeyboardJog(enabled = true) {
  const executeCommand = useArmStore((s) => s.executeCommand);
  const held = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (!enabled) return;

    function onKeyDown(e: KeyboardEvent) {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      if (k in MOVE_KEYS || k in ROTATE_KEYS) {
        held.current.add(k);
        e.preventDefault();
      }
    }
    function onKeyUp(e: KeyboardEvent) {
      const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      held.current.delete(k);
    }
    function onBlur() {
      held.current.clear();
    }

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);

    const timer = window.setInterval(() => {
      if (held.current.size === 0) return;
      let delta = { x: 0, y: 0, z: 0 };
      let rotate = 0;
      for (const k of held.current) {
        const m = MOVE_KEYS[k];
        if (m) {
          delta = { x: delta.x + m.x, y: delta.y + m.y, z: delta.z + m.z };
        }
        if (k in ROTATE_KEYS) {
          rotate += ROTATE_KEYS[k];
        }
      }
      if (delta.x || delta.y || delta.z) {
        executeCommand({ type: 'move_delta', delta, source: 'keyboard' });
      }
      if (rotate) {
        executeCommand({ type: 'rotate_joint', joint: 'joint_1', deltaRad: rotate, source: 'keyboard' });
      }
    }, TICK_MS);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      window.clearInterval(timer);
      held.current.clear();
    };
  }, [enabled, executeCommand]);
}
