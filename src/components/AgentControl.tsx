import { useCallback, useRef, useState } from 'react';
import { useArmStore } from '../store/armStore';
import { useSpeechRecognition } from '../hooks/useSpeechRecognition';
import { validateAgentCommands, type AgentResponse } from '../lib/agentCommands';

interface Turn {
  id: number;
  role: 'user' | 'agent' | 'system';
  text: string;
}

let turnId = 0;

function speak(text: string) {
  if (!('speechSynthesis' in window)) return;
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(new SpeechSynthesisUtterance(text));
}

/**
 * Phase 3B (optional, bonus-scored) — free-form natural language, routed
 * through an LLM reasoning layer (server/index.js, Gemini) that converts it
 * into the same MotionCommand vocabulary the deterministic pipeline already
 * understands. The model NEVER moves the arm directly: its output is
 * re-validated client-side (validateAgentCommands) and then executed
 * through the exact same armStore.executeCommand -> safety gate -> IK path
 * as every other input source. An out-of-bounds or malformed model output
 * is rejected there, same as it would be from any other source.
 */
export default function AgentControl() {
  const executeCommand = useArmStore((s) => s.executeCommand);
  const tipPosition = useArmStore((s) => s.tipPosition);
  const keyPanel = useArmStore((s) => s.keyPanel);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [textInput, setTextInput] = useState('');
  const [busy, setBusy] = useState(false);
  const historyRef = useRef<{ role: 'user' | 'agent'; text: string }[]>([]);

  const addTurn = (role: Turn['role'], text: string) => {
    setTurns((prev) => [...prev.slice(-19), { id: turnId++, role, text }]);
  };

  const handleInstruction = useCallback(
    async (instruction: string) => {
      if (!keyPanel) {
        addTurn('system', 'Arm not loaded yet.');
        return;
      }
      addTurn('user', instruction);
      historyRef.current.push({ role: 'user', text: instruction });
      setBusy(true);

      try {
        const res = await fetch('/api/agent', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            instruction,
            state: { tipPosition },
            keyPanel,
            history: historyRef.current.slice(-8),
          }),
        });

        if (!res.ok) {
          const body = await res.json().catch(() => ({}));
          const reason = body.error ?? `HTTP ${res.status}`;
          addTurn('system', `Agent request failed: ${reason}`);
          return;
        }

        const data: AgentResponse = await res.json();
        historyRef.current.push({ role: 'agent', text: data.understood });

        if (data.clarification) {
          addTurn('agent', data.clarification);
          speak(data.clarification);
          return;
        }

        addTurn('agent', data.understood);
        speak(data.understood);

        const { commands, errors } = validateAgentCommands(data.commands ?? []);
        for (const err of errors) {
          addTurn('system', `Rejected before execution — ${err}`);
        }

        for (const command of commands) {
          const result = await executeCommand(command);
          if (!result.accepted) {
            addTurn('system', `Stopped: ${result.reason}`);
            speak(`I couldn't finish that — ${result.reason}`);
            break;
          }
        }
        if (commands.length && errors.length === 0) {
          addTurn('system', `Done — executed ${commands.length} step(s).`);
        }
      } catch (err) {
        addTurn('system', `Network error: ${err instanceof Error ? err.message : String(err)}`);
      } finally {
        setBusy(false);
      }
    },
    [executeCommand, tipPosition, keyPanel],
  );

  const { supported, listening, toggleListening } = useSpeechRecognition(
    (transcript) => handleInstruction(transcript),
    (message) => addTurn('system', `Speech recognition error: ${message}`),
  );

  const submitText = (e: React.FormEvent) => {
    e.preventDefault();
    if (!textInput.trim() || busy) return;
    handleInstruction(textInput);
    setTextInput('');
  };

  return (
    <div className="panel">
      <div className="panel-header">
        <h2>Agent (bonus — Phase 3B)</h2>
      </div>
      <div className="agent-help">
        Free-form instructions, e.g. "nudge the tip a couple centimeters toward the panel and tap
        the 5 key twice." Ambiguous requests get a clarifying question instead of a guess. Every
        command still passes through the same safety gate as every other input.
      </div>

      {supported && (
        <button className={`mic-btn ${listening ? 'mic-active' : ''}`} onClick={toggleListening} disabled={busy}>
          {listening ? '● Listening… (click to stop)' : '🎙 Click to speak an instruction'}
        </button>
      )}

      <form className="voice-text-form" onSubmit={submitText}>
        <input
          type="text"
          value={textInput}
          onChange={(e) => setTextInput(e.target.value)}
          placeholder='e.g. "move toward the panel and tap key 5 twice"'
          disabled={busy}
        />
        <button type="submit" disabled={busy}>
          {busy ? '…' : 'Send'}
        </button>
      </form>

      <div className="agent-conversation">
        {turns.length === 0 && <div className="log-empty">No conversation yet.</div>}
        {turns.map((t) => (
          <div key={t.id} className={`agent-turn agent-turn-${t.role}`}>
            <span className="agent-turn-role">{t.role === 'user' ? 'you' : t.role}</span>
            <span className="agent-turn-text">{t.text}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
