import { useRef, useState } from 'react';
import { useArmStore } from '../store/armStore';
import { TOUCH_TOLERANCE_M } from '../lib/constants';
import { parsePin } from '../lib/pinAutopilot';

type StepStatus = 'pending' | 'active' | 'success' | 'failed' | 'skipped';

interface Step {
  key: string;
  status: StepStatus;
  errorMm?: number;
}

const TOUCH_TOLERANCE_MM = TOUCH_TOLERANCE_M * 1000;

export default function PinEntryPanel() {
  const executeCommand = useArmStore((s) => s.executeCommand);
  const pushLog = useArmStore((s) => s.pushLog);
  const [pin, setPin] = useState('');
  const [steps, setSteps] = useState<Step[]>([]);
  const [running, setRunning] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const abortRef = useRef(false);

  const runSequence = async () => {
    const parsed = parsePin(pin);
    if (!parsed.ok) {
      setValidationError(parsed.reason);
      return;
    }
    setValidationError(null);
    setRunning(true);
    abortRef.current = false;
    const digits = parsed.digits;
    const initialSteps: Step[] = digits.map((d) => ({ key: d, status: 'pending' }));
    setSteps(initialSteps);
    pushLog('autopilot', 'info', `Starting autonomous PIN entry: ${pin}`);

    let stoppedEarly = false;
    for (let i = 0; i < digits.length; i++) {
      if (abortRef.current) {
        setSteps((prev) => prev.map((s, idx) => (idx >= i ? { ...s, status: 'skipped' } : s)));
        stoppedEarly = true;
        pushLog('autopilot', 'error', `PIN entry stopped by operator at digit ${i + 1} ("${digits[i]}").`);
        break;
      }
      setSteps((prev) => prev.map((s, idx) => (idx === i ? { ...s, status: 'active' } : s)));
      const result = await executeCommand({ type: 'touch_key', key: digits[i], source: 'autopilot' });
      if (result.accepted) {
        const errorMm = (result.positionError ?? 0) * 1000;
        setSteps((prev) => prev.map((s, idx) => (idx === i ? { ...s, status: 'success', errorMm } : s)));
      } else {
        setSteps((prev) => prev.map((s, idx) => (idx === i ? { ...s, status: 'failed' } : s)));
        pushLog('autopilot', 'error', `PIN entry aborted at digit ${i + 1} ("${digits[i]}"): ${result.reason}`);
        stoppedEarly = true;
        break;
      }
    }

    if (!stoppedEarly) {
      pushLog('autopilot', 'success', `PIN "${pin}" entered successfully — all 6 keys touched in sequence.`);
    }
    setRunning(false);
  };

  const stop = () => {
    abortRef.current = true;
  };

  const complete = steps.length === 6 && steps.every((s) => s.status === 'success');

  return (
    <div className="flex flex-col gap-3 p-5 text-xs text-muted">
      <div className="text-xs font-medium uppercase tracking-wide text-muted">Autonomous PIN entry</div>

      <div className="flex gap-2">
        <input
          type="text"
          inputMode="numeric"
          maxLength={6}
          value={pin}
          disabled={running}
          onChange={(e) => setPin(e.target.value.replace(/[^1-6]/g, '').slice(0, 6))}
          placeholder="6-digit PIN (keys 1-6)"
          className="flex-1 rounded-lg bg-surface2 px-2 py-1 font-mono text-ink outline-none ring-1 ring-hairline focus:ring-accent2"
        />
        {running ? (
          <button
            onClick={stop}
            className="rounded-lg border border-hairline bg-surface2 px-3 py-1 text-ink transition-colors hover:bg-hairline/40"
          >
            Stop
          </button>
        ) : (
          <button
            onClick={runSequence}
            disabled={pin.length !== 6}
            className="rounded-lg bg-accent2 px-3 py-1 text-white transition-colors hover:opacity-90 disabled:opacity-40"
          >
            Enter PIN
          </button>
        )}
      </div>
      {validationError && <div className="text-danger">{validationError}</div>}

      {steps.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {steps.map((s, i) => (
            <div
              key={i}
              className={`flex min-w-[52px] flex-col items-center gap-0.5 rounded-lg border p-1.5 ${
                s.status === 'success'
                  ? 'border-success/30 bg-success/10'
                  : s.status === 'failed'
                    ? 'border-danger/30 bg-danger/10'
                    : s.status === 'active'
                      ? 'border-accent/30 bg-accent/10'
                      : 'border-hairline bg-surface2'
              }`}
            >
              <span className="font-mono text-sm font-semibold text-ink">{s.key}</span>
              <span
                className={`font-mono text-[10px] ${
                  s.status === 'success' ? 'text-success' : s.status === 'failed' ? 'text-danger' : 'text-muted'
                }`}
              >
                {s.status === 'success' &&
                  `✓ ${s.errorMm?.toFixed(2)}mm (${(((s.errorMm ?? 0) / TOUCH_TOLERANCE_MM) * 100).toFixed(0)}%)`}
                {s.status === 'failed' && '✗ failed'}
                {s.status === 'active' && '…'}
                {s.status === 'skipped' && 'skipped'}
                {s.status === 'pending' && ''}
              </span>
            </div>
          ))}
        </div>
      )}
      {complete && <div className="text-success">PIN entered successfully — all 6 keys within ±{TOUCH_TOLERANCE_MM.toFixed(0)}mm.</div>}
    </div>
  );
}
