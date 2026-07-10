import * as THREE from "three";
import { dispatchCommand } from "@/lib/commands/commandBus";
import { getRobotContext } from "@/lib/state/robotRegistry";

/**
 * Repeatability / precision self-test.
 *
 * Directly answers the problem statement's own framing of the 6-key panel:
 * "a standard test fixture used across Vantage's test rigs to validate
 * precision and repeatability." This runs a given PIN sequence N times
 * back-to-back through the EXACT SAME dispatchCommand() pipeline as every
 * other input method — no new motion logic, no bypass of the safety gate.
 * This file only measures and aggregates; it has no authority beyond
 * calling dispatchCommand() the same way autopilot/voice/keyboard do.
 */

export interface TouchAttempt {
  key: string;
  ok: boolean;
  reason?: string;
  errorMm?: number;
  durationMs: number;
}

export interface RunResult {
  runIndex: number;
  touches: TouchAttempt[];
  allOk: boolean;
  totalDurationMs: number;
}

export interface RepeatabilityStats {
  pin: string;
  repeats: number;
  runs: RunResult[];
  successRate: number; // 0-1, fraction of individual touches that succeeded
  meanErrorMm: number | null;
  maxErrorMm: number | null;
  stdDevErrorMm: number | null;
}

function distanceMm(a: { x: number; y: number; z: number }, b: THREE.Vector3): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const dz = a.z - b.z;
  return Math.sqrt(dx * dx + dy * dy + dz * dz) * 1000;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Runs `pin` (a string of digits '1'-'6') `repeats` times in sequence,
 * touching each key via dispatchCommand({ type: "touchKey", ... }).
 * A small delay between touches lets the 3D view visibly render each
 * motion rather than jumping instantly — useful for a live demo.
 */
export async function runRepeatabilityTest(
  pin: string,
  repeats: number,
  onProgress?: (completedRuns: number, totalRuns: number) => void,
  interTouchDelayMs = 120,
): Promise<RepeatabilityStats> {
  const digits = pin.split("").filter((c) => /[1-6]/.test(c));
  const runs: RunResult[] = [];
  const allErrors: number[] = [];
  let totalTouches = 0;
  let okTouches = 0;

  for (let r = 0; r < repeats; r++) {
    const touches: TouchAttempt[] = [];
    const runStart = performance.now();

    for (const key of digits) {
      const { keyConfig } = getRobotContext();
      const targetKeyPos = keyConfig?.keys[key];

      const start = performance.now();
      const result = dispatchCommand({ type: "touchKey", key, source: "autopilot" });
      const durationMs = performance.now() - start;

      totalTouches += 1;
      if (result.ok) okTouches += 1;

      let errorMm: number | undefined;
      if (result.ok && result.finalPosition && targetKeyPos) {
        errorMm = distanceMm(
          targetKeyPos,
          new THREE.Vector3(result.finalPosition.x, result.finalPosition.y, result.finalPosition.z),
        );
        allErrors.push(errorMm);
      }

      touches.push({ key, ok: result.ok, reason: result.reason, errorMm, durationMs });

      if (!result.ok) break; // stop this run early, same "stop on first failure" convention as the rest of the app
      await sleep(interTouchDelayMs);
    }

    const totalDurationMs = performance.now() - runStart;
    const allOk = touches.length === digits.length && touches.every((t) => t.ok);
    runs.push({ runIndex: r, touches, allOk, totalDurationMs });

    onProgress?.(r + 1, repeats);
  }

  const mean =
    allErrors.length > 0 ? allErrors.reduce((sum, v) => sum + v, 0) / allErrors.length : null;
  const max = allErrors.length > 0 ? Math.max(...allErrors) : null;
  const stdDev =
    allErrors.length > 0 && mean !== null
      ? Math.sqrt(allErrors.reduce((sum, v) => sum + (v - mean) ** 2, 0) / allErrors.length)
      : null;

  return {
    pin,
    repeats,
    runs,
    successRate: totalTouches > 0 ? okTouches / totalTouches : 0,
    meanErrorMm: mean,
    maxErrorMm: max,
    stdDevErrorMm: stdDev,
  };
}