import { useCallback, useRef, useState } from 'react';
import { useArmStore } from '../store/armStore';
import { useSpeechRecognition } from '../hooks/useSpeechRecognition';
import { validateAgentCommands, type AgentResponse } from '../lib/agentCommands';
import type { MotionCommand } from '../lib/types';
import { MicIcon } from './icons';

type StepStatus = 'pending' | 'active' | 'ok' | 'failed';

interface StepView {
  label: string;
  status: StepStatus;
  reason?: string;
}

type EntryKind = 'done' | 'partial' | 'clarify' | 'rejected' | 'error';

interface Turn {
  id: number;
  instruction: string;
  understood: string;
  kind: EntryKind;
  steps: StepView[];
}

let turnId = 0;

function speak(text: string) {
  if (!('speechSynthesis' in window) || !text) return;
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(new SpeechSynthesisUtterance(text));
}
function stopSpeaking() {
  if ('speechSynthesis' in window) window.speechSynthesis.cancel();
}

function describeCommand(cmd: MotionCommand): string {
  switch (cmd.type) {
    case 'move_delta':
      return `jog (${cmd.delta.x.toFixed(3)}, ${cmd.delta.y.toFixed(3)}, ${cmd.delta.z.toFixed(3)})`;
    case 'move_to':
      return `move to (${cmd.target.x.toFixed(3)}, ${cmd.target.y.toFixed(3)}, ${cmd.target.z.toFixed(3)})`;
    case 'rotate_joint':
      return `rotate ${cmd.joint} by ${((cmd.deltaRad * 180) / Math.PI).toFixed(0)}°`;
    case 'touch_key':
      return `touch key ${cmd.key}`;
    case 'home':
      return 'return home';
  }
}

/**
 * Phase 3B (optional, bonus-scored) — free-form natural language, routed
 * through an LLM reasoning layer (server/index.js, Gemini) that converts it
 * into the same MotionCommand vocabulary the deterministic pipeline already
 * understands. The model NEVER moves the arm directly: its output is
 * re-validated client-side (validateAgentCommands) and then executed
 * through the exact same armStore.executeCommand -> safety gate -> IK path
 * as every other input source, one step at a time, stopping at the first
 * rejection with a live per-step checklist so the operator can see exactly
 * how far a multi-step plan got.
 */
export default function AgentControl() {
  const executeCommand = useArmStore((s) => s.executeCommand);
  const tipPosition = useArmStore((s) => s.tipPosition);
  const keyPanel = useArmStore((s) => s.keyPanel);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [textInput, setTextInput] = useState('');
  const [busy, setBusy] = useState(false);
  const historyRef = useRef<{ role: 'user' | 'agent'; text: string }[]>([]);
  const abortRef = useRef(false);

  const patchTop = (fn: (t: Turn) => Turn) => setTurns((prev) => (prev.length === 0 ? prev : [fn(prev[0]), ...prev.slice(1)]));

  const handleInstruction = useCallback(
    async (instruction: string) => {
      const trimmed = instruction.trim();
      if (!trimmed || !keyPanel) return;

      historyRef.current.push({ role: 'user', text: trimmed });
      abortRef.current = false;
      setBusy(true);
      setTurns((prev) => [{ id: turnId++, instruction: trimmed, understood: '', kind: 'done', steps: [] }, ...prev.slice(0, 19)]);

      try {
        const res = await fetch('/api/agent', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ instruction: trimmed, state: { tipPosition }, keyPanel, history: historyRef.current.slice(-8) }),
        });

        if (!res.ok) {
          const body = await res.json().catch(() => ({}));
          const reason: string = body.error ?? `HTTP ${res.status}`;
          patchTop((t) => ({ ...t, kind: 'error', understood: reason }));
          return;
        }

        const data: AgentResponse = await res.json();
        historyRef.current.push({ role: 'agent', text: data.understood });

        if (data.clarification) {
          patchTop((t) => ({ ...t, kind: 'clarify', understood: data.clarification! }));
          speak(data.clarification);
          return;
        }

        const { commands, errors } = validateAgentCommands(data.commands ?? []);
        const rejectedSteps: StepView[] = errors.map((e) => ({ label: e, status: 'failed' as const, reason: 'rejected before execution' }));
        const initialSteps: StepView[] = [...commands.map((c) => ({ label: describeCommand(c), status: 'pending' as const })), ...rejectedSteps];
        patchTop((t) => ({ ...t, understood: data.understood, steps: initialSteps }));
        speak(data.understood);

        let allOk = errors.length === 0;
        for (let i = 0; i < commands.length; i++) {
          if (abortRef.current) {
            patchTop((t) => ({ ...t, steps: t.steps.map((s, idx) => (idx >= i ? { ...s, status: 'failed', reason: 'stopped by operator' } : s)) }));
            allOk = false;
            break;
          }
          patchTop((t) => ({ ...t, steps: t.steps.map((s, idx) => (idx === i ? { ...s, status: 'active' } : s)) }));
          const result = await executeCommand(commands[i]);
          patchTop((t) => ({
            ...t,
            steps: t.steps.map((s, idx) => (idx === i ? { ...s, status: result.accepted ? 'ok' : 'failed', reason: result.reason } : s)),
          }));
          if (!result.accepted) {
            allOk = false;
            speak(`I couldn't finish that — ${result.reason}`);
            break;
          }
        }

        if (allOk) {
          patchTop((t) => ({ ...t, kind: 'done' }));
          if (commands.length) speak('Done.');
        } else {
          patchTop((t) => ({ ...t, kind: errors.length && commands.length === 0 ? 'rejected' : 'partial' }));
        }
      } catch (err) {
        patchTop((t) => ({ ...t, kind: 'error', understood: err instanceof Error ? err.message : String(err) }));
      } finally {
        setBusy(false);
      }
    },
    [executeCommand, tipPosition, keyPanel],
  );

  const { supported, listening, interimTranscript, start, toggleListening } = useSpeechRecognition(
    (transcript) => handleInstruction(transcript),
    (message) => setTurns((prev) => [{ id: turnId++, instruction: '(voice)', understood: message, kind: 'error', steps: [] }, ...prev]),
  );

  const submitText = (e: React.FormEvent) => {
    e.preventDefault();
    if (!textInput.trim() || busy) return;
    handleInstruction(textInput);
    setTextInput('');
  };

  // Pause & listen: silence the arm's spoken readback and resume the mic —
  // the natural "wait, let me correct that" gesture during a voice demo.
  function pauseAndListen() {
    stopSpeaking();
    if (!listening) start();
  }

  function stopRun() {
    abortRef.current = true;
    stopSpeaking();
  }

  return (
    <div className="flex flex-col gap-3 p-5 text-xs text-muted">
      <div className="text-xs font-medium uppercase tracking-wide text-muted">Agent (bonus — Phase 3B)</div>
      <div className="text-[11px] leading-snug text-muted">
        Free-form instructions, e.g. "nudge the tip a couple centimeters toward the panel and tap the 5 key twice."
        Ambiguous requests get a clarifying question instead of a guess. Every command still passes through the
        same safety gate as every other input.
      </div>

      <div className="flex flex-wrap gap-2">
        {supported && (
          <button
            onClick={toggleListening}
            disabled={busy}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors disabled:opacity-40 ${
              listening ? 'bg-danger text-white hover:opacity-90' : 'bg-accent2 text-white hover:opacity-90'
            }`}
          >
            {listening ? (
              <>
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-white" /> Listening — click to stop
              </>
            ) : (
              <>
                <MicIcon className="h-3.5 w-3.5" /> Agentic voice
              </>
            )}
          </button>
        )}
        {supported && (
          <button
            onClick={pauseAndListen}
            className="rounded-lg border border-hairline bg-surface2 px-3 py-1.5 text-xs text-ink transition-colors hover:bg-hairline/40"
            title="Silence the arm's spoken response and resume listening"
          >
            ⏸ Pause &amp; listen
          </button>
        )}
        {busy && (
          <button onClick={stopRun} className="rounded-lg border border-hairline bg-surface2 px-3 py-1.5 text-xs text-ink transition-colors hover:bg-hairline/40">
            Stop
          </button>
        )}
      </div>

      <form onSubmit={submitText} className="flex gap-2">
        <input
          className="flex-1 rounded-lg bg-surface2 px-2 py-1 font-mono text-ink outline-none ring-1 ring-hairline focus:ring-accent2 disabled:opacity-40"
          placeholder='e.g. "move toward the panel and tap key 5 twice"'
          value={textInput}
          onChange={(e) => setTextInput(e.target.value)}
          disabled={busy}
        />
        <button type="submit" disabled={busy || !textInput.trim()} className="rounded-lg bg-accent2 px-3 py-1 text-white transition-colors hover:opacity-90 disabled:opacity-40">
          {busy ? '…' : 'Send'}
        </button>
      </form>

      {interimTranscript && <span className="text-xs italic text-muted">"{interimTranscript}"</span>}

      <div className="flex flex-col gap-2 font-mono">
        {turns.length === 0 && <div className="text-muted">No requests yet — requires ANTHROPIC_API_KEY on the server.</div>}
        {turns.map((t) => (
          <div key={t.id} className="border-b border-hairline pb-2">
            <div className="text-muted">you: "{t.instruction}"</div>
            {t.kind === 'error' && <div className="text-danger">✗ error: {t.understood}</div>}
            {t.kind === 'clarify' && <div className="text-accent">? {t.understood}</div>}
            {t.kind === 'rejected' && <div className="text-danger">✗ {t.understood || 'rejected before execution'}</div>}
            {(t.kind === 'done' || t.kind === 'partial') && t.understood && (
              <div className={t.kind === 'done' ? 'text-success' : 'text-accent'}>
                {t.kind === 'done' ? '✓' : '◐'} {t.understood}
              </div>
            )}
            {t.steps.length > 0 && (
              <ul className="mt-1 flex flex-col gap-0.5 pl-2">
                {t.steps.map((s, idx) => (
                  <li
                    key={idx}
                    className={
                      s.status === 'ok'
                        ? 'text-success'
                        : s.status === 'failed'
                          ? 'text-danger'
                          : s.status === 'active'
                            ? 'text-accent2'
                            : 'text-muted'
                    }
                  >
                    {s.status === 'ok' ? '✓' : s.status === 'failed' ? '✗' : s.status === 'active' ? '▸' : '•'} {s.label}
                    {s.status === 'failed' && s.reason ? ` — ${s.reason}` : ''}
                  </li>
                ))}
              </ul>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
