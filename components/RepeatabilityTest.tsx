"use client";

import { useState, useCallback } from "react";
import { runRepeatabilityTest, RepeatabilityStats } from "@/lib/testing/repeatabilityTest";

export default function RepeatabilityTest() {
  const [pin, setPin] = useState("123456");
  const [repeats, setRepeats] = useState(5);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [stats, setStats] = useState<RepeatabilityStats | null>(null);

  const handleRun = useCallback(async () => {
    if (running) return;
    setRunning(true);
    setStats(null);
    setProgress({ done: 0, total: repeats });

    try {
      const result = await runRepeatabilityTest(pin, repeats, (done, total) =>
        setProgress({ done, total }),
      );
      setStats(result);
    } finally {
      setRunning(false);
    }
  }, [pin, repeats, running]);

  return (
    <div className="space-y-3 p-4 border border-neutral-800 rounded-md">
      <div className="text-xs uppercase tracking-wide text-neutral-400">
        Precision &amp; Repeatability Self-Test
      </div>

      <div className="flex items-center gap-2 text-sm">
        <label className="text-neutral-400">PIN</label>
        <input
          value={pin}
          onChange={(e) => setPin(e.target.value.replace(/[^1-6]/g, "").slice(0, 6))}
          disabled={running}
          placeholder="123456"
          className="w-24 rounded-md bg-neutral-900 border border-neutral-700 px-2 py-1 text-neutral-200"
        />
        <label className="text-neutral-400 ml-2">Repeats</label>
        <input
          type="number"
          min={1}
          max={50}
          value={repeats}
          onChange={(e) => setRepeats(Math.max(1, Math.min(50, Number(e.target.value) || 1)))}
          disabled={running}
          className="w-16 rounded-md bg-neutral-900 border border-neutral-700 px-2 py-1 text-neutral-200"
        />
        <button
          onClick={handleRun}
          disabled={running || pin.length === 0}
          className="ml-2 px-3 py-1.5 rounded-md bg-blue-600 hover:bg-blue-500 text-white text-sm disabled:opacity-50"
        >
          {running ? "Running…" : "Run Test"}
        </button>
      </div>

      {progress && running && (
        <div className="text-xs text-neutral-500">
          Run {progress.done} / {progress.total}…
        </div>
      )}

      {stats && (
        <div className="text-xs space-y-2 pt-2 border-t border-neutral-800">
          <div className="grid grid-cols-2 gap-x-4 gap-y-1 font-mono">
            <span className="text-neutral-500">Success rate</span>
            <span className={stats.successRate === 1 ? "text-green-400" : "text-yellow-400"}>
              {(stats.successRate * 100).toFixed(1)}%
            </span>

            <span className="text-neutral-500">Mean error</span>
            <span className="text-neutral-200">
              {stats.meanErrorMm !== null ? `${stats.meanErrorMm.toFixed(2)}mm` : "—"}
            </span>

            <span className="text-neutral-500">Max error</span>
            <span className="text-neutral-200">
              {stats.maxErrorMm !== null ? `${stats.maxErrorMm.toFixed(2)}mm` : "—"}
            </span>

            <span className="text-neutral-500">Std dev</span>
            <span className="text-neutral-200">
              {stats.stdDevErrorMm !== null ? `${stats.stdDevErrorMm.toFixed(2)}mm` : "—"}
            </span>
          </div>

          <details className="pt-1">
            <summary className="cursor-pointer text-neutral-500">Per-run breakdown</summary>
            <div className="mt-1 space-y-0.5 max-h-40 overflow-y-auto">
              {stats.runs.map((run) => (
                <div key={run.runIndex} className={run.allOk ? "text-green-400" : "text-red-400"}>
                  Run {run.runIndex + 1}: {run.allOk ? "✓" : "✗"} {run.totalDurationMs.toFixed(0)}ms —{" "}
                  {run.touches.map((t) => `${t.key}${t.errorMm !== undefined ? `(${t.errorMm.toFixed(1)}mm)` : ""}`).join(" ")}
                  {!run.allOk && ` — stopped: ${run.touches[run.touches.length - 1]?.reason ?? ""}`}
                </div>
              ))}
            </div>
          </details>
        </div>
      )}
    </div>
  );
}