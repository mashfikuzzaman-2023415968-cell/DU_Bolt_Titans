import { useRef, useCallback } from 'react';

/**
 * Fires `callback` immediately on press, then repeatedly while held.
 * Shared by any press-and-hold jog control (joystick Z buttons, on-screen
 * rotate buttons) so they all repeat at the same cadence.
 */
export function useHoldToRepeat(callback: () => void, intervalMs = 90) {
  const timer = useRef<number | null>(null);

  const start = useCallback(() => {
    if (timer.current !== null) return;
    callback();
    timer.current = window.setInterval(callback, intervalMs);
  }, [callback, intervalMs]);

  const stop = useCallback(() => {
    if (timer.current !== null) {
      window.clearInterval(timer.current);
      timer.current = null;
    }
  }, []);

  return {
    onPointerDown: start,
    onPointerUp: stop,
    onPointerLeave: stop,
    onPointerCancel: stop,
  };
}
