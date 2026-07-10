"use client";

import { useEffect, useState } from "react";
import { dispatchCommand } from "@/lib/commands/commandBus";
import { onRobotReady } from "@/lib/state/robotRegistry";

const STEP = 0.015; // meters per keypress — same magnitude as one joystick tick

const KEY_MAP: Record<string, { x?: number; y?: number; z?: number }> = {
  w: { y: STEP },
  s: { y: -STEP },
  a: { x: -STEP },
  d: { x: STEP },
  arrowup: { y: STEP },
  arrowdown: { y: -STEP },
  arrowleft: { x: -STEP },
  arrowright: { x: STEP },
  q: { z: STEP },
  e: { z: -STEP },
};

/**
 * Phase 2 — keyboard control. Emits the same "jog" MotionCommand shape as
 * JoystickControl, through the same dispatchCommand -> safety gate -> IK
 * path. Deliberately does NOT touch the robot or IK solver directly.
 */
export default function KeyboardControl() {
  const [ready, setReady] = useState(false);
  const [enabled, setEnabled] = useState(true);

  useEffect(() => onRobotReady(() => setReady(true)), []);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (!enabled) return;
      const target = e.target as HTMLElement | null;
      if (target && ["INPUT", "TEXTAREA"].includes(target.tagName)) return;

      const delta = KEY_MAP[e.key.toLowerCase()];
      if (!delta) return;

      e.preventDefault();
      void dispatchCommand({ type: "jog", delta, source: "keyboard" });
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [enabled]);

  return (
    <div className="flex flex-col gap-3 p-5">
      <div className="text-xs font-medium uppercase tracking-wide text-muted">Keyboard jog</div>
      <div className="flex flex-col gap-1.5 rounded-md border border-hairline bg-surface2 p-3 font-mono text-xs text-ink">
        <div className="flex justify-between"><span className="text-muted">W/S or ↑/↓</span><span>jog Y</span></div>
        <div className="flex justify-between"><span className="text-muted">A/D or ←/→</span><span>jog X</span></div>
        <div className="flex justify-between"><span className="text-muted">Q/E</span><span>jog Z</span></div>
      </div>
      <label className="flex items-center gap-2 text-xs text-muted">
        <input
          type="checkbox"
          checked={enabled}
          onChange={(e) => setEnabled(e.target.checked)}
          className="accent-accent2"
        />
        capture keyboard
      </label>
      {!ready && <div className="text-xs text-muted">waiting for robot to load…</div>}
    </div>
  );
}
