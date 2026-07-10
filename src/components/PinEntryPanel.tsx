import { useState } from 'react';
import { useArmStore } from '../store/armStore';

type StepStatus = 'pending' | 'active' | 'success' | 'failed' | 'skipped';

interface Step {
  key: string;
  status: StepStatus;
  errorMm?: number;
}

const PIN_PATTERN = /^[1-6]{6}$/;

export default function PinEntryPanel() {
  const executeCommand = useArmStore((s) => s.executeCommand);
  const pushLog = useArmStore((s) => s.pushLog);
  const [pin, setPin] = useState('');
  const [steps, setSteps] = useState<Step[]>([]);
  const [running, setRunning] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);

  const runSequence = async () => {
    if (!PIN_PATTERN.test(pin)) {
      setValidationError('PIN must be exactly 6 digits, each 1–6 (the test panel only has keys 1–6).');
      return;
    }
    setValidationError(null);
    setRunning(true);
    const digits = pin.split('');
    const initialSteps: Step[] = digits.map((d) => ({ key: d, status: 'pending' }));
    setSteps(initialSteps);
    pushLog('autopilot', 'info', `Starting autonomous PIN entry: ${pin}`);

    let aborted = false;
    for (let i = 0; i < digits.length; i++) {
      if (aborted) {
        setSteps((prev) => prev.map((s, idx) => (idx === i ? { ...s, status: 'skipped' } : s)));
        continue;
      }
      setSteps((prev) => prev.map((s, idx) => (idx === i ? { ...s, status: 'active' } : s)));
      const result = await executeCommand({ type: 'touch_key', key: digits[i], source: 'autopilot' });
      if (result.accepted) {
        setSteps((prev) =>
          prev.map((s, idx) =>
            idx === i ? { ...s, status: 'success', errorMm: (result.positionError ?? 0) * 1000 } : s,
          ),
        );
      } else {
        setSteps((prev) => prev.map((s, idx) => (idx === i ? { ...s, status: 'failed' } : s)));
        pushLog('autopilot', 'error', `PIN entry aborted at digit ${i + 1} ("${digits[i]}"): ${result.reason}`);
        aborted = true;
      }
    }

    if (!aborted) {
      pushLog('autopilot', 'success', `PIN "${pin}" entered successfully — all 6 keys touched in sequence.`);
    }
    setRunning(false);
  };

  return (
    <div className="panel">
      <div className="panel-header">
        <h2>Autonomous PIN entry</h2>
      </div>

      <div className="pin-input-row">
        <input
          type="text"
          inputMode="numeric"
          maxLength={6}
          value={pin}
          disabled={running}
          onChange={(e) => setPin(e.target.value.replace(/[^0-9]/g, ''))}
          placeholder="e.g. 132546"
        />
        <button onClick={runSequence} disabled={running || pin.length !== 6}>
          {running ? 'Running…' : 'Enter PIN'}
        </button>
      </div>
      {validationError && <div className="pin-error">{validationError}</div>}

      {steps.length > 0 && (
        <div className="pin-steps">
          {steps.map((s, i) => (
            <div key={i} className={`pin-step pin-step-${s.status}`}>
              <span className="pin-step-key">{s.key}</span>
              <span className="pin-step-status">
                {s.status === 'success' && `✓ ${s.errorMm?.toFixed(2)}mm`}
                {s.status === 'failed' && '✗ failed'}
                {s.status === 'active' && '…'}
                {s.status === 'skipped' && 'skipped'}
                {s.status === 'pending' && ''}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
