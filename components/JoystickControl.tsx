"use client";

import { useEffect, useRef, useState } from "react";
import { dispatchCommand } from "@/lib/commands/commandBus";
import { onRobotReady } from "@/lib/state/robotRegistry";

// Meters of jog per tick, scaled by how far the knob is dragged from center.
// Tick cadence is tuned to match animate.ts's minimum move duration (80ms) —
// ticking any slower than the animation leaves a stationary gap between
// moves that reads as stutter; ticking at (near) the same cadence keeps the
// arm continuously in motion while a jog is held, which is most of what
// made a teammate's (Sara's) build feel smoother than an earlier pass here.
const STEP = 0.015;
const TICK_MS = 90;

function clamp(v: number, lo: number, hi: number) {
  return Math.min(hi, Math.max(lo, v));
}

/**
 * Phase 2 — on-screen joystick. Emits the exact same "jog" MotionCommand
 * that KeyboardControl emits; both go through dispatchCommand (commandBus.ts)
 * and are therefore validated by the same safety gate and solved by the
 * same IK. This is the clearest place to point at "one pipeline, many
 * triggers" during the demo.
 */
export default function JoystickControl() {
  const padRef = useRef<HTMLDivElement | null>(null);
  const [ready, setReady] = useState(false);
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const draggingRef = useRef(false);
  const knobRef = useRef({ x: 0, y: 0 });
  const intervalRef = useRef<number | null>(null);

  useEffect(() => onRobotReady(() => setReady(true)), []);
  useEffect(() => {
    return () => {
      if (intervalRef.current) window.clearInterval(intervalRef.current);
    };
  }, []);

  function startTicking() {
    if (intervalRef.current) return;
    intervalRef.current = window.setInterval(() => {
      const { x, y } = knobRef.current;
      if (x === 0 && y === 0) return;
      // Screen "up" (negative y) should jog +Y in the arm's base frame.
      void dispatchCommand({
        type: "jog",
        delta: { x: x * STEP, y: -y * STEP },
        source: "joystick",
      });
    }, TICK_MS);
  }

  function stopTicking() {
    if (intervalRef.current) {
      window.clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
  }

  function updateKnobFromEvent(e: React.PointerEvent) {
    const pad = padRef.current;
    if (!pad) return;
    const rect = pad.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const nx = clamp((e.clientX - cx) / (rect.width / 2), -1, 1);
    const ny = clamp((e.clientY - cy) / (rect.height / 2), -1, 1);
    knobRef.current = { x: nx, y: ny };
    setKnob({ x: nx, y: ny });
  }

  function handlePointerDown(e: React.PointerEvent) {
    draggingRef.current = true;
    (e.target as Element).setPointerCapture(e.pointerId);
    updateKnobFromEvent(e);
    startTicking();
  }

  function handlePointerMove(e: React.PointerEvent) {
    if (!draggingRef.current) return;
    updateKnobFromEvent(e);
  }

  function handlePointerUp() {
    draggingRef.current = false;
    knobRef.current = { x: 0, y: 0 };
    setKnob({ x: 0, y: 0 });
    stopTicking();
  }

  function jogZ(dir: 1 | -1) {
    void dispatchCommand({ type: "jog", delta: { z: dir * STEP }, source: "joystick" });
  }

  return (
    <div className="flex flex-col items-center gap-4 p-5">
      <div className="text-xs font-medium uppercase tracking-wide text-muted">Jog X / Y</div>
      <div
        ref={padRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={handlePointerUp}
        className="relative h-32 w-32 touch-none rounded-full border border-hairline bg-surface2 shadow-inner"
      >
        <div
          className="absolute h-6 w-6 -translate-x-1/2 -translate-y-1/2 rounded-full bg-accent2 shadow-md transition-transform"
          style={{ left: `${50 + knob.x * 40}%`, top: `${50 + knob.y * 40}%` }}
        />
      </div>
      <div className="flex gap-2">
        <button
          className="rounded-md border border-hairline bg-surface2 px-3 py-1.5 text-xs font-medium text-ink transition-colors hover:bg-hairline/40 disabled:opacity-40"
          disabled={!ready}
          onClick={() => jogZ(1)}
        >
          Z+
        </button>
        <button
          className="rounded-md border border-hairline bg-surface2 px-3 py-1.5 text-xs font-medium text-ink transition-colors hover:bg-hairline/40 disabled:opacity-40"
          disabled={!ready}
          onClick={() => jogZ(-1)}
        >
          Z−
        </button>
      </div>
      {!ready && <div className="text-xs text-muted">waiting for robot to load…</div>}
    </div>
  );
}
