"use client";

import { useCallback, useEffect, useState } from "react";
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
  "rotate base 30 degrees",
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

  // Dev-only test hook: SpeechRecognition needs a real mic and can't be
  // driven from a headless/scripted browser, so this lets the exact same
  // parse -> dispatch path be exercised end-to-end without speaking
  // (e.g. `window.__testVoice("touch key 3")` from devtools or a CDP script).
  useEffect(() => {
    if (process.env.NODE_ENV === "production") return;
    (window as any).__testVoice = handleFinalTranscript;
    return () => {
      delete (window as any).__testVoice;
    };
  }, [handleFinalTranscript]);

  const { listening, supported, interimTranscript, toggle } = useSpeechRecognition({
    onFinalTranscript: handleFinalTranscript,
  });

  if (!supported) {
    return (
      <div className="p-4 text-sm text-neutral-400">
        Voice control isn&apos;t supported in this browser — use Chrome or Edge.
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3 p-4" style={{ minWidth: 260 }}>
      <div className="text-xs uppercase tracking-wide text-neutral-400">Voice</div>

      <div className="flex items-center gap-3">
        <button
          onClick={toggle}
          className={`rounded-md px-3 py-1.5 text-xs font-medium text-white transition-colors ${
            listening ? "bg-red-600 hover:bg-red-500" : "bg-blue-600 hover:bg-blue-500"
          }`}
        >
          {listening ? "● Listening — click to stop" : "🎤 Start voice control"}
        </button>
      </div>
      {interimTranscript && (
        <span className="text-xs italic text-neutral-500">&quot;{interimTranscript}&quot;</span>
      )}

      <details className="text-xs text-neutral-500">
        <summary className="cursor-pointer">Supported phrases</summary>
        <ul className="mt-1 list-inside list-disc space-y-0.5">
          {HELP_EXAMPLES.map((ex) => (
            <li key={ex}>{ex}</li>
          ))}
        </ul>
      </details>

      <div className="flex flex-col gap-1 font-mono text-xs">
        {history.map((h, i) => (
          <div key={i}>
            <span className="text-neutral-500">heard: &quot;{h.transcript}&quot;</span>{" — "}
            <span className={h.ok ? "text-green-400" : "text-red-400"}>
              {h.ok ? `✓ ${h.understood}` : `✗ ${h.reason ?? "not understood"}`}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
