"use client";

import { useEffect, useRef, useState } from "react";
import { dispatchCommand } from "@/lib/commands/commandBus";
import { onRobotReady } from "@/lib/state/robotRegistry";

// Meters of jog per tick, scaled by how far the knob is dragged from center.
const STEP = 0.01;
const TICK_MS = 120;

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
      dispatchCommand({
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
    dispatchCommand({ type: "jog", delta: { z: dir * STEP }, source: "joystick" });
  }

  return (
    <div className="flex flex-col items-center gap-3 p-4">
      <div className="text-xs uppercase tracking-wide text-neutral-400">Joystick (X/Y)</div>
      <div
        ref={padRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={handlePointerUp}
        className="relative h-32 w-32 touch-none rounded-full border border-neutral-700 bg-neutral-900"
      >
        <div
          className="absolute h-6 w-6 -translate-x-1/2 -translate-y-1/2 rounded-full bg-blue-500"
          style={{ left: `${50 + knob.x * 40}%`, top: `${50 + knob.y * 40}%` }}
        />
      </div>
      <div className="flex gap-2">
        <button
          className="rounded bg-neutral-800 px-3 py-1 text-xs hover:bg-neutral-700 disabled:opacity-40"
          disabled={!ready}
          onClick={() => jogZ(1)}
        >
          Z+
        </button>
        <button
          className="rounded bg-neutral-800 px-3 py-1 text-xs hover:bg-neutral-700 disabled:opacity-40"
          disabled={!ready}
          onClick={() => jogZ(-1)}
        >
          Z−
        </button>
      </div>
      {!ready && <div className="text-xs text-neutral-600">waiting for robot to load…</div>}
    </div>
  );
}
