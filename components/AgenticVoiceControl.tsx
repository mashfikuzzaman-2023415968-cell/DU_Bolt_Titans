"use client";

import { useCallback, useState } from "react";
import { useSpeechRecognition } from "@/lib/commands/useSpeechRecognition";
import { AgentResponse } from "@/lib/agent/schema";
import { dispatchAgentSteps, summarizeResults } from "@/lib/agent/dispatchAgentSteps";

interface LogEntry {
  transcript: string;
  understood: string;
  ok: boolean;
  reason?: string;
  isClarification?: boolean;
}

function speak(text: string, onEnd?: () => void) {
  if (typeof window === "undefined" || !window.speechSynthesis) return;
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.onend = () => onEnd?.();
  window.speechSynthesis.speak(utterance);
}

function stopSpeaking() {
  if (typeof window === "undefined" || !window.speechSynthesis) return;
  window.speechSynthesis.cancel();
}

export default function AgenticVoiceControl() {
  const [log, setLog] = useState<LogEntry[]>([]);
  const [typedInput, setTypedInput] = useState("");
  const [busy, setBusy] = useState(false);

  const handleInstruction = useCallback(async (transcript: string) => {
    setBusy(true);
    try {
      const res = await fetch("/api/agent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ transcript }),
      });

      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        const reason = errBody?.error ?? `agent request failed (${res.status})`;
        setLog((l) => [{ transcript, understood: "", ok: false, reason }, ...l].slice(0, 8));
        speak("Sorry, something went wrong processing that.");
        return;
      }

      const agentResponse: AgentResponse = await res.json();

      if (agentResponse.clarificationNeeded) {
        const question = agentResponse.clarificationQuestion || "Could you clarify that?";
        setLog((l) =>
          [{ transcript, understood: question, ok: false, isClarification: true }, ...l].slice(0, 8),
        );
        speak(question);
        return;
      }

      const results = dispatchAgentSteps(agentResponse.steps);
      const summary = summarizeResults(agentResponse.understoodSummary, results);
      const allOk = results.every((r) => r.ok) && results.length > 0;

      setLog((l) =>
        [{ transcript, understood: summary, ok: allOk, reason: allOk ? undefined : summary }, ...l].slice(0, 8),
      );
      speak(summary);
    } finally {
      setBusy(false);
    }
  }, []);

  const { listening, supported, interimTranscript, start, toggle } = useSpeechRecognition({
    onFinalTranscript: handleInstruction,
  });

  const handleTypedSubmit = () => {
    if (!typedInput.trim()) return;
    handleInstruction(typedInput.trim());
    setTypedInput("");
  };

  const handlePauseAndListen = useCallback(() => {
    stopSpeaking();
    if (!listening) {
      start();
    }
  }, [listening, start]);

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-3">
        {supported ? (
          <button
            onClick={toggle}
            disabled={busy}
            className={`px-4 py-2 rounded-md font-medium text-white transition-colors ${
              listening ? "bg-red-600 hover:bg-red-500" : "bg-purple-600 hover:bg-purple-500"
            } disabled:opacity-50`}
          >
            {listening ? "● Listening — click to stop" : "🎙 Start agentic voice"}
          </button>
        ) : (
          <span className="text-sm text-neutral-400">Speech recognition unsupported here — use text below.</span>
        )}

        {supported && (
          <button
            onClick={handlePauseAndListen}
            disabled={busy}
            className="px-3 py-2 rounded-md bg-neutral-700 hover:bg-neutral-600 text-sm text-white disabled:opacity-50"
            title="Stop the arm's current response and resume listening"
          >
            ⏸ Pause & listen
          </button>
        )}

        {interimTranscript && <span className="text-neutral-400 text-sm italic">"{interimTranscript}"</span>}
        {busy && <span className="text-neutral-400 text-sm">thinking…</span>}
      </div>

      <div className="flex gap-2">
        <input
          value={typedInput}
          onChange={(e) => setTypedInput(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && handleTypedSubmit()}
          placeholder='e.g. "nudge the tip toward the panel and tap key 5 twice"'
          className="flex-1 rounded-md bg-neutral-900 border border-neutral-700 px-3 py-2 text-sm text-neutral-200"
        />
        <button
          onClick={handleTypedSubmit}
          disabled={busy}
          className="px-3 py-2 rounded-md bg-neutral-700 hover:bg-neutral-600 text-sm text-white disabled:opacity-50"
        >
          Send
        </button>
      </div>

      <div className="space-y-1">
        {log.map((entry, i) => (
          <div key={i} className="text-xs">
            <span className="text-neutral-500">"{entry.transcript}"</span>{" — "}
            {entry.isClarification ? (
              <span className="text-yellow-400">? {entry.understood}</span>
            ) : entry.ok ? (
              <span className="text-green-400">✓ {entry.understood}</span>
            ) : (
              <span className="text-red-400">✗ {entry.reason ?? entry.understood}</span>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}