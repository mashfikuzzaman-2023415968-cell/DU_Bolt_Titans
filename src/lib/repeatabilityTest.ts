import { useArmStore } from '../store/armStore';

/**
 * Precision & repeatability self-test. Directly answers the problem
 * statement's own framing of the 6-key panel: "a standard test fixture
 * used across Vantage's test rigs to validate precision and
 * repeatability." Ported from a teammate's (raisa's) branch and adapted
 * to this store's executeCommand API.
 *
 * Runs a given PIN sequence N times back-to-back through the exact same
 * armStore.executeCommand pipeline every other input source uses (tagged
 * source: 'autopilot', the same value PinEntryPanel already uses) — no new
 * motion logic, no bypass of the safety gate. This file only measures and
 * aggregates what the pipeline reports back; it has no authority beyond
 * calling executeCommand the same way PinEntryPanel does.
 *
 * positionError on a successful touch_key result is the IK solver's actual
 * converged distance to the touch waypoint (armStore.ts resolves this per
 * command type) — not re-derived here, since the pipeline already measures
 * it once, correctly, and duplicating that measurement would just be a
 * second place for it to drift out of sync.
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

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Runs `pin` (a string of digits '1'-'6') `repeats` times in sequence,
 * touching each key via executeCommand({ type: 'touch_key', ... }). A
 * small delay between touches lets the 3D view visibly render each motion
 * rather than jumping instantly — useful for a live demo.
 */
export async function runRepeatabilityTest(
  pin: string,
  repeats: number,
  onProgress?: (completedRuns: number, totalRuns: number) => void,
  interTouchDelayMs = 120,
): Promise<RepeatabilityStats> {
  const digits = pin.split('').filter((c) => /[1-6]/.test(c));
  const runs: RunResult[] = [];
  const allErrors: number[] = [];
  let totalTouches = 0;
  let okTouches = 0;

  for (let r = 0; r < repeats; r++) {
    const touches: TouchAttempt[] = [];
    const runStart = performance.now();

    for (const key of digits) {
      const start = performance.now();
      const result = await useArmStore.getState().executeCommand({ type: 'touch_key', key, source: 'autopilot' });
      const durationMs = performance.now() - start;

      totalTouches += 1;
      if (result.accepted) okTouches += 1;

      let errorMm: number | undefined;
      if (result.accepted && result.positionError !== undefined) {
        errorMm = result.positionError * 1000;
        allErrors.push(errorMm);
      }

      touches.push({ key, ok: result.accepted, reason: result.reason, errorMm, durationMs });

      if (!result.accepted) break; // stop this run early, same "stop on first failure" convention as the rest of the app
      await sleep(interTouchDelayMs);
    }

    const totalDurationMs = performance.now() - runStart;
    const allOk = touches.length === digits.length && touches.every((t) => t.ok);
    runs.push({ runIndex: r, touches, allOk, totalDurationMs });

    onProgress?.(r + 1, repeats);
  }

  const mean = allErrors.length > 0 ? allErrors.reduce((sum, v) => sum + v, 0) / allErrors.length : null;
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
