"use client";

import { useEffect, useState } from "react";
import { dispatchCommand } from "@/lib/commands/commandBus";
import { onRobotReady } from "@/lib/state/robotRegistry";

const STEP = 0.01; // meters per keypress — same magnitude as one joystick tick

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
      dispatchCommand({ type: "jog", delta, source: "keyboard" });
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [enabled]);

  return (
    <div className="flex flex-col gap-2 p-4 text-xs text-neutral-400">
      <div className="text-xs uppercase tracking-wide text-neutral-400">Keyboard</div>
      <div className="font-mono leading-relaxed">
        W/S or ↑/↓ — jog Y<br />
        A/D or ←/→ — jog X<br />
        Q/E — jog Z
      </div>
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={enabled}
          onChange={(e) => setEnabled(e.target.checked)}
        />
        capture keyboard
      </label>
      {!ready && <div className="text-neutral-600">waiting for robot to load…</div>}
    </div>
  );
}
