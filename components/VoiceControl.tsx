"use client";

import { useCallback, useState } from "react";
import { dispatchCommand } from "@/lib/commands/commandBus";
import { parseVoiceCommand } from "@/lib/commands/voiceGrammar";
import { useSpeechRecognition } from "@/lib/commands/useSpeechRecognition";

interface HeardEntry {
  transcript: string;
  understood: string;
  ok: boolean;
  reason?: string;
}

const HELP_EXAMPLES = [
  "move up / move down / move left / move right",
  "move forward 5 cm",
  "rotate base 30 degree",
  "rotate shoulder left 20 degrees",
  "touch key 3",
];

export default function VoiceControl() {
  const [history, setHistory] = useState<HeardEntry[]>([]);

  const handleFinalTranscript = useCallback((raw: string) => {
    const { command, understood, error } = parseVoiceCommand(raw);

    if (!command) {
      setHistory((h) => [{ transcript: raw, understood, ok: false, reason: error }, ...h].slice(0, 8));
      return;
    }

    const result = dispatchCommand({ ...command, source: "voice" });
    setHistory((h) => [{ transcript: raw, understood, ok: result.ok, reason: result.reason }, ...h].slice(0, 8));
  }, []);

  const { listening, supported, interimTranscript, toggle } = useSpeechRecognition({
    onFinalTranscript: handleFinalTranscript,
  });

  if (!supported) {
    return <div className="text-sm text-neutral-400">Voice control isn't supported in this browser — use Chrome or Edge.</div>;
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-3">
        <button
          onClick={toggle}
          className={`px-4 py-2 rounded-md font-medium text-white transition-colors ${
            listening ? "bg-red-600 hover:bg-red-500" : "bg-blue-600 hover:bg-blue-500"
          }`}
        >
          {listening ? "● Listening — click to stop" : "🎤 Start voice control"}
        </button>
        {interimTranscript && <span className="text-neutral-400 text-sm italic">"{interimTranscript}"</span>}
      </div>

      <details className="text-xs text-neutral-500">
        <summary className="cursor-pointer">Supported phrases</summary>
        <ul className="list-disc list-inside mt-1 space-y-0.5">
          {HELP_EXAMPLES.map((ex) => <li key={ex}>{ex}</li>)}
        </ul>
      </details>

      <div className="space-y-1">
        {history.map((h, i) => (
          <div key={i} className="text-xs">
            <span className="text-neutral-500">heard: "{h.transcript}"</span>{" — "}
            <span className={h.ok ? "text-green-400" : "text-red-400"}>
              {h.ok ? `✓ ${h.understood}` : `✗ ${h.reason ?? "not understood"}`}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}