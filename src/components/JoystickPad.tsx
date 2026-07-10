import { useCallback, useRef, useState } from 'react';
import { useArmStore } from '../store/armStore';
import { useHoldToRepeat } from '../hooks/useHoldToRepeat';
import { JOG_STEP_M } from '../lib/constants';

const PAD_RADIUS = 60; // px

/**
 * Two-axis pad jogs X/Y (pad's vertical axis -> world +X "forward", pad's
 * horizontal axis -> world +Y "left/right" — a top-down-map convention).
 * Z is a separate pair of hold buttons since a 2D pad only has two axes.
 * Every tick just emits a `move_delta` MotionCommand through the same
 * store.executeCommand pipeline as every other control surface.
 */
export default function JoystickPad() {
  const executeCommand = useArmStore((s) => s.executeCommand);
  const padRef = useRef<HTMLDivElement>(null);
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const knobPos = useRef({ x: 0, y: 0 }); // logic reads this; state above is only for the visual transform
  const dragging = useRef(false);
  const intervalRef = useRef<number | null>(null);

  const sendJog = useCallback(
    (nx: number, ny: number) => {
      // nx, ny are normalized [-1, 1] pad offsets.
      executeCommand({
        type: 'move_delta',
        delta: { x: -ny * JOG_STEP_M, y: nx * JOG_STEP_M, z: 0 },
        source: 'joystick',
      });
    },
    [executeCommand],
  );

  const updateFromEvent = useCallback((clientX: number, clientY: number) => {
    const pad = padRef.current;
    if (!pad) return;
    const rect = pad.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > PAD_RADIUS) {
      dx = (dx / dist) * PAD_RADIUS;
      dy = (dy / dist) * PAD_RADIUS;
    }
    knobPos.current = { x: dx, y: dy };
    setKnob({ x: dx, y: dy });
    return { nx: dx / PAD_RADIUS, ny: dy / PAD_RADIUS };
  }, []);

  const stopDrag = useCallback(() => {
    dragging.current = false;
    knobPos.current = { x: 0, y: 0 };
    setKnob({ x: 0, y: 0 });
    if (intervalRef.current !== null) {
      window.clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
  }, []);

  const onPointerDown = useCallback(
    (e: React.PointerEvent) => {
      dragging.current = true;
      (e.target as Element).setPointerCapture(e.pointerId);
      const n = updateFromEvent(e.clientX, e.clientY);
      if (n) sendJog(n.nx, n.ny);
      intervalRef.current = window.setInterval(() => {
        const k = knobPos.current;
        sendJog(k.x / PAD_RADIUS, k.y / PAD_RADIUS);
      }, 90);
    },
    [sendJog, updateFromEvent],
  );

  const onPointerMove = useCallback(
    (e: React.PointerEvent) => {
      if (!dragging.current) return;
      updateFromEvent(e.clientX, e.clientY);
    },
    [updateFromEvent],
  );

  const zUp = useHoldToRepeat(() =>
    executeCommand({ type: 'move_delta', delta: { x: 0, y: 0, z: JOG_STEP_M }, source: 'joystick' }),
  );
  const zDown = useHoldToRepeat(() =>
    executeCommand({ type: 'move_delta', delta: { x: 0, y: 0, z: -JOG_STEP_M }, source: 'joystick' }),
  );

  return (
    <div className="flex flex-col items-center gap-4 p-5">
      <div className="text-xs font-medium uppercase tracking-wide text-muted">Jog X / Y</div>
      <div
        ref={padRef}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={stopDrag}
        onPointerCancel={stopDrag}
        className="relative h-[120px] w-[120px] touch-none rounded-full border border-hairline bg-surface2 shadow-inner"
      >
        <div
          className="absolute left-1/2 top-1/2 h-6 w-6 -translate-x-1/2 -translate-y-1/2 rounded-full bg-accent2 shadow-md"
          style={{ transform: `translate(-50%, -50%) translate(${knob.x}px, ${knob.y}px)` }}
        />
      </div>
      <div className="flex gap-2">
        <button
          className="rounded-md border border-hairline bg-surface2 px-3 py-1.5 text-xs font-medium text-ink transition-colors hover:bg-hairline/40"
          {...zUp}
        >
          Z+
        </button>
        <button
          className="rounded-md border border-hairline bg-surface2 px-3 py-1.5 text-xs font-medium text-ink transition-colors hover:bg-hairline/40"
          {...zDown}
        >
          Z−
        </button>
      </div>
    </div>
  );
}
