import { useCallback, useState } from 'react';
import { runRepeatabilityTest, type RepeatabilityStats } from '../lib/repeatabilityTest';

/**
 * Precision & repeatability self-test — ported from a teammate's (raisa's)
 * branch into the Autopilot tab, alongside the single-run PinEntryPanel
 * above it. Reuses the exact same executeCommand pipeline; this component
 * only drives it in a loop and displays what comes back.
 */
export default function RepeatabilityTest() {
  const [pin, setPin] = useState('123456');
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
      const result = await runRepeatabilityTest(pin, repeats, (done, total) => setProgress({ done, total }));
      setStats(result);
    } finally {
      setRunning(false);
    }
  }, [pin, repeats, running]);

  return (
    <div className="flex flex-col gap-3 border-t border-hairline p-5 text-xs text-muted">
      <div className="text-xs font-medium uppercase tracking-wide text-muted">Precision &amp; repeatability self-test</div>
      <div className="text-[11px] leading-snug text-muted">
        Runs the PIN sequence back-to-back N times through the same pipeline as a single manual run, measuring
        real per-touch error (mm) against the ±5mm tolerance — this is what validates the panel's precision and
        repeatability, not just whether one run succeeds.
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <label className="text-muted">PIN</label>
        <input
          value={pin}
          onChange={(e) => setPin(e.target.value.replace(/[^1-6]/g, '').slice(0, 6))}
          disabled={running}
          placeholder="123456"
          className="w-20 rounded-md bg-surface2 px-2 py-1 font-mono text-ink outline-none ring-1 ring-hairline focus:ring-accent2"
        />
        <label className="ml-1 text-muted">Repeats</label>
        <input
          type="number"
          min={1}
          max={50}
          value={repeats}
          onChange={(e) => setRepeats(Math.max(1, Math.min(50, Number(e.target.value) || 1)))}
          disabled={running}
          className="w-16 rounded-md bg-surface2 px-2 py-1 font-mono text-ink outline-none ring-1 ring-hairline focus:ring-accent2"
        />
        <button
          onClick={handleRun}
          disabled={running || pin.length === 0}
          className="ml-1 rounded-lg bg-accent2 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:opacity-90 disabled:opacity-40"
        >
          {running ? 'Running…' : 'Run Test'}
        </button>
      </div>

      {progress && running && (
        <div className="text-xs text-muted">
          Run {progress.done} / {progress.total}…
        </div>
      )}

      {stats && (
        <div className="flex flex-col gap-2 border-t border-hairline pt-2 text-xs">
          <div className="grid grid-cols-2 gap-x-4 gap-y-1 font-mono">
            <span className="text-muted">Success rate</span>
            <span className={stats.successRate === 1 ? 'text-success' : 'text-accent'}>
              {(stats.successRate * 100).toFixed(1)}%
            </span>

            <span className="text-muted">Mean error</span>
            <span className="text-ink">{stats.meanErrorMm !== null ? `${stats.meanErrorMm.toFixed(2)}mm` : '—'}</span>

            <span className="text-muted">Max error</span>
            <span className="text-ink">{stats.maxErrorMm !== null ? `${stats.maxErrorMm.toFixed(2)}mm` : '—'}</span>

            <span className="text-muted">Std dev</span>
            <span className="text-ink">{stats.stdDevErrorMm !== null ? `${stats.stdDevErrorMm.toFixed(2)}mm` : '—'}</span>
          </div>

          <details>
            <summary className="cursor-pointer select-none text-muted">Per-run breakdown</summary>
            <div className="mt-1 flex max-h-40 flex-col gap-0.5 overflow-y-auto font-mono">
              {stats.runs.map((run) => (
                <div key={run.runIndex} className={run.allOk ? 'text-success' : 'text-danger'}>
                  Run {run.runIndex + 1}: {run.allOk ? '✓' : '✗'} {run.totalDurationMs.toFixed(0)}ms —{' '}
                  {run.touches.map((t) => `${t.key}${t.errorMm !== undefined ? `(${t.errorMm.toFixed(1)}mm)` : ''}`).join(' ')}
                  {!run.allOk && ` — stopped: ${run.touches[run.touches.length - 1]?.reason ?? ''}`}
                </div>
              ))}
            </div>
          </details>
        </div>
      )}
    </div>
  );
}
