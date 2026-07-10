"use client";

import { useCallback, useEffect, useState } from "react";
import { dispatchCommand } from "@/lib/commands/commandBus";
import { parseVoiceCommand } from "@/lib/commands/voiceGrammar";
import { useSpeechRecognition } from "@/lib/commands/useSpeechRecognition";
import { MicIcon } from "@/components/icons";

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

  const handleFinalTranscript = useCallback(async (raw: string) => {
    const { command, understood, error } = parseVoiceCommand(raw);

    if (!command) {
      setHistory((h) => [{ transcript: raw, understood, ok: false, reason: error }, ...h].slice(0, 8));
      return;
    }

    const result = await dispatchCommand({ ...command, source: "voice" });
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
      <div className="p-5 text-sm text-muted">
        Voice control isn&apos;t supported in this browser — use Chrome or Edge.
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3 p-5">
      <div className="text-xs font-medium uppercase tracking-wide text-muted">Voice</div>

      <button
        onClick={toggle}
        className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-white transition-colors ${
          listening ? "bg-danger hover:opacity-90" : "bg-accent2 hover:opacity-90"
        }`}
      >
        {listening ? (
          <>
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-white" /> Listening — click to stop
          </>
        ) : (
          <>
            <MicIcon className="h-3.5 w-3.5" /> Start voice control
          </>
        )}
      </button>
      {interimTranscript && (
        <span className="text-xs italic text-muted">&quot;{interimTranscript}&quot;</span>
      )}

      <details className="text-xs text-muted">
        <summary className="cursor-pointer select-none">Supported phrases</summary>
        <ul className="mt-1 list-inside list-disc space-y-0.5">
          {HELP_EXAMPLES.map((ex) => (
            <li key={ex}>{ex}</li>
          ))}
        </ul>
      </details>

      <div className="flex flex-col gap-1.5 font-mono text-xs">
        {history.map((h, i) => (
          <div key={i} className="border-b border-hairline pb-1.5">
            <span className="text-muted">heard: &quot;{h.transcript}&quot;</span>{" — "}
            <span className={h.ok ? "text-success" : "text-danger"}>
              {h.ok ? `✓ ${h.understood}` : `✗ ${h.reason ?? "not understood"}`}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
