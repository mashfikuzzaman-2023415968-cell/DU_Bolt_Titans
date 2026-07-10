"use client";

import { useEffect, useRef, useState } from "react";
import { dispatchCommand } from "@/lib/commands/commandBus";
import { onRobotReady, getRobotContext } from "@/lib/state/robotRegistry";
import {
  parsePin,
  approachTarget,
  touchDistance,
  isWithinTouchTolerance,
  TOUCH_TOLERANCE_M,
} from "@/lib/autopilot/pinAutopilot";

const TOUCH_TOLERANCE_MM = TOUCH_TOLERANCE_M * 1000;

interface StepResult {
  key: string;
  ok: boolean;
  distanceMm: number | null;
  message: string;
}

// Pacing between steps so a human watching the demo can actually see each
// approach/touch/retract, not required by the spec (which is purely
// kinematic — see Phase 4.2).
const STEP_DELAY_MS = 350;

function sleep(ms: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, ms));
}

/**
 * Phase 4 — autonomous PIN entry. For each digit: move to an approach pose
 * above the key (along key.config.json's approach_axis), touch straight
 * down onto the key, verify the stylus landed within the +/-5mm tolerance,
 * then retract before moving to the next key. Every motion goes through
 * dispatchCommand — the exact same command bus + safety gate + IK path
 * used by the joystick and keyboard (see lib/commands/commandBus.ts).
 */
export default function PinAutopilot() {
  const [ready, setReady] = useState(false);
  const [pin, setPin] = useState("");
  const [running, setRunning] = useState(false);
  const [steps, setSteps] = useState<StepResult[]>([]);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef(false);

  useEffect(() => onRobotReady(() => setReady(true)), []);
  useEffect(() => () => { abortRef.current = true; }, []);

  async function runPin() {
    setError(null);
    setSteps([]);

    const parsed = parsePin(pin);
    if (!parsed.ok) {
      setError(parsed.reason);
      return;
    }

    const { keyConfig } = getRobotContext();
    if (!keyConfig) {
      setError("key panel config not loaded yet");
      return;
    }

    abortRef.current = false;
    setRunning(true);

    for (const digit of parsed.digits) {
      if (abortRef.current) break;
      const keyPos = keyConfig.keys[digit];
      const approach = approachTarget(keyPos);

      const approachResult = await dispatchCommand({
        type: "moveTo",
        target: approach,
        source: "autopilot",
      });
      if (!approachResult.ok) {
        const message = `approach failed: ${approachResult.reason}`;
        setSteps((s) => [...s, { key: digit, ok: false, distanceMm: null, message }]);
        setError(`PIN entry aborted at key ${digit} — ${message}`);
        break;
      }
      await sleep(STEP_DELAY_MS);
      if (abortRef.current) break;

      const touchResult = await dispatchCommand({
        type: "touchKey",
        key: digit as "1" | "2" | "3" | "4" | "5" | "6",
        source: "autopilot",
      });
      if (!touchResult.ok || !touchResult.finalPosition) {
        const message = `touch failed: ${touchResult.reason}`;
        setSteps((s) => [...s, { key: digit, ok: false, distanceMm: null, message }]);
        setError(`PIN entry aborted at key ${digit} — ${message}`);
        break;
      }

      const distance = touchDistance(touchResult.finalPosition, keyPos);
      const withinTolerance = isWithinTouchTolerance(touchResult.finalPosition, keyPos);
      const distanceMm = distance * 1000;
      setSteps((s) => [
        ...s,
        {
          key: digit,
          ok: withinTolerance,
          distanceMm,
          message: withinTolerance
            ? `touched — ${distanceMm.toFixed(2)}mm error (tolerance ±${TOUCH_TOLERANCE_MM.toFixed(0)}mm, ${((distanceMm / TOUCH_TOLERANCE_MM) * 100).toFixed(0)}% used)`
            : `outside ±${TOUCH_TOLERANCE_MM.toFixed(0)}mm tolerance (${distanceMm.toFixed(2)}mm) — treated as a miss`,
        },
      ]);

      if (!withinTolerance) {
        setError(
          `PIN entry aborted at key ${digit} — touch landed ${distanceMm.toFixed(2)}mm from target, outside the ±${TOUCH_TOLERANCE_MM.toFixed(0)}mm tolerance`,
        );
        break;
      }

      await sleep(STEP_DELAY_MS);
      if (abortRef.current) break;

      // retract to the approach height before moving to the next key
      await dispatchCommand({ type: "moveTo", target: approach, source: "autopilot" });
      await sleep(STEP_DELAY_MS);
    }

    setRunning(false);
  }

  function stop() {
    abortRef.current = true;
    setRunning(false);
  }

  const complete = steps.length === 6 && steps.every((s) => s.ok);

  return (
    <div className="flex flex-col gap-3 p-5 text-xs text-muted">
      <div className="text-xs font-medium uppercase tracking-wide text-muted">
        Phase 4 — PIN Autopilot
      </div>
      <div className="flex gap-2">
        <input
          className="flex-1 rounded-lg bg-surface2 px-2 py-1 font-mono text-ink outline-none ring-1 ring-hairline focus:ring-accent2"
          value={pin}
          maxLength={6}
          placeholder="6-digit PIN (keys 1-6)"
          disabled={running}
          onChange={(e) => setPin(e.target.value.replace(/[^1-6]/g, "").slice(0, 6))}
        />
        {running ? (
          <button
            className="rounded-lg border border-hairline bg-surface2 px-3 py-1 text-ink transition-colors hover:bg-hairline/40"
            onClick={stop}
          >
            Stop
          </button>
        ) : (
          <button
            className="rounded-lg bg-accent2 px-3 py-1 text-white transition-colors hover:opacity-90 disabled:opacity-40"
            disabled={!ready || pin.length !== 6}
            onClick={runPin}
          >
            Run
          </button>
        )}
      </div>
      {error && <div className="text-danger">{error}</div>}
      {steps.length > 0 && (
        <ul className="flex flex-col gap-1 font-mono">
          {steps.map((s, i) => (
            <li key={i} className={s.ok ? "text-success" : "text-danger"}>
              {s.ok ? "✓" : "✗"} key {s.key}: {s.message}
            </li>
          ))}
        </ul>
      )}
      {complete && <div className="text-success">PIN entered successfully.</div>}
      {!ready && <div className="text-muted">waiting for robot to load…</div>}
    </div>
  );
}
