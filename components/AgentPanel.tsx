"use client";

import { useCallback, useRef, useState } from "react";
import { useSpeechRecognition } from "@/lib/commands/useSpeechRecognition";
import { AgentResponse } from "@/lib/agent/schema";
import {
  dispatchAgentSteps,
  summarizeResults,
  describeStep,
  StepResult,
} from "@/lib/agent/dispatchAgentSteps";
import { MicIcon } from "@/components/icons";

type EntryKind = "done" | "partial" | "clarify" | "rejected" | "error";

interface StepView {
  label: string;
  status: "pending" | "active" | "ok" | "failed";
  reason?: string;
}

interface HistoryEntry {
  instruction: string;
  understood: string;
  kind: EntryKind;
  detail?: string;
  steps: StepView[];
}

// --- browser text-to-speech (readback of the understood plan / clarification) ---
function speak(text: string) {
  if (typeof window === "undefined" || !window.speechSynthesis || !text) return;
  const utterance = new SpeechSynthesisUtterance(text);
  window.speechSynthesis.speak(utterance);
}
function stopSpeaking() {
  if (typeof window === "undefined" || !window.speechSynthesis) return;
  window.speechSynthesis.cancel();
}

/**
 * Phase 3B (optional bonus) — agentic natural-language control.
 *
 * Free-form text or speech -> POST /api/agent (server-side Claude call) -> an
 * ORDERED plan of steps -> dispatchAgentSteps, which runs each step through
 * the exact same dispatchCommand() + safety gate + IK as every other input.
 * The plan is spoken back to the operator, executed step by step (stopping at
 * the first rejection), and can be interrupted mid-run. Nothing here can move
 * the arm on its own — every step is re-validated and safety-gated downstream.
 */
export default function AgentPanel() {
  const [instruction, setInstruction] = useState("");
  const [busy, setBusy] = useState(false);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const abortRef = useRef(false);

  const runInstruction = useCallback(async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    setBusy(true);
    abortRef.current = false;

    try {
      const res = await fetch("/api/agent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ transcript: trimmed }),
      });
      const data = await res.json();

      if (!data.ok) {
        const errorEntry: HistoryEntry = {
          instruction: trimmed,
          understood: "",
          kind: "error",
          detail: data.reason,
          steps: [],
        };
        setHistory((h) => [errorEntry, ...h].slice(0, 8));
        speak("Sorry, I couldn't process that.");
        return;
      }

      const plan = data as AgentResponse & { ok: true };

      if (plan.clarificationNeeded) {
        const question = plan.clarificationQuestion || plan.understoodSummary || "Could you clarify that?";
        const clarifyEntry: HistoryEntry = {
          instruction: trimmed,
          understood: question,
          kind: "clarify",
          steps: [],
        };
        setHistory((h) => [clarifyEntry, ...h].slice(0, 8));
        speak(question);
        return;
      }

      // Seed one history entry, then let dispatchAgentSteps drive it live.
      const initialSteps: StepView[] = plan.steps.map((s) => ({ label: describeStep(s), status: "pending" }));
      const seedEntry: HistoryEntry = {
        instruction: trimmed,
        understood: plan.understoodSummary,
        kind: "done",
        steps: initialSteps,
      };
      setHistory((h) => [seedEntry, ...h].slice(0, 8));

      const patchTop = (fn: (entry: HistoryEntry) => HistoryEntry) =>
        setHistory((h) => (h.length === 0 ? h : [fn(h[0]), ...h.slice(1)]));

      speak(plan.understoodSummary);

      const results = await dispatchAgentSteps(plan.steps, {
        shouldAbort: () => abortRef.current,
        onStepStart: (i) =>
          patchTop((e) => ({
            ...e,
            steps: e.steps.map((s, idx) => (idx === i ? { ...s, status: "active" } : s)),
          })),
        onStepDone: (i, r: StepResult) =>
          patchTop((e) => ({
            ...e,
            steps: e.steps.map((s, idx) =>
              idx === i ? { ...s, status: r.ok ? "ok" : "failed", reason: r.reason } : s,
            ),
          })),
      });

      const allOk = results.length === plan.steps.length && results.every((r) => r.ok);
      const summary = summarizeResults(plan.understoodSummary, results);
      patchTop((e) => ({ ...e, kind: allOk ? "done" : "partial", detail: allOk ? undefined : summary }));
      speak(summary);
    } catch (err) {
      const catchEntry: HistoryEntry = {
        instruction: trimmed,
        understood: "",
        kind: "error",
        detail: err instanceof Error ? err.message : "network error",
        steps: [],
      };
      setHistory((h) => [catchEntry, ...h].slice(0, 8));
    } finally {
      setBusy(false);
    }
  }, []);

  const { listening, supported, interimTranscript, start, toggle } = useSpeechRecognition({
    onFinalTranscript: (t) => {
      setInstruction(t);
      runInstruction(t);
    },
  });

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    runInstruction(instruction);
    setInstruction("");
  }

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
      <div className="text-xs font-medium uppercase tracking-wide text-muted">Phase 3B — Agent (bonus)</div>

      <div className="flex flex-wrap gap-2">
        {supported && (
          <button
            type="button"
            onClick={toggle}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
              listening ? "bg-danger text-white hover:opacity-90" : "bg-accent2 text-white hover:opacity-90"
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
            type="button"
            onClick={pauseAndListen}
            className="rounded-lg border border-hairline bg-surface2 px-3 py-1.5 text-xs text-ink transition-colors hover:bg-hairline/40"
            title="Silence the arm's spoken response and resume listening"
          >
            ⏸ Pause &amp; listen
          </button>
        )}
        {busy && (
          <button
            type="button"
            onClick={stopRun}
            className="rounded-lg border border-hairline bg-surface2 px-3 py-1.5 text-xs text-ink transition-colors hover:bg-hairline/40"
          >
            Stop
          </button>
        )}
      </div>

      <form onSubmit={handleSubmit} className="flex gap-2">
        <input
          className="flex-1 rounded-lg bg-surface2 px-2 py-1 font-mono text-ink outline-none ring-1 ring-hairline focus:ring-accent2"
          placeholder='e.g. "nudge toward the panel and tap key 5 twice"'
          value={instruction}
          onChange={(e) => setInstruction(e.target.value)}
          disabled={busy}
        />
        <button
          type="submit"
          disabled={busy || !instruction.trim()}
          className="rounded-lg bg-accent2 px-3 py-1 text-white transition-colors hover:opacity-90 disabled:opacity-40"
        >
          {busy ? "…" : "Send"}
        </button>
      </form>

      {interimTranscript && <span className="text-xs italic text-muted">&quot;{interimTranscript}&quot;</span>}

      <div className="flex flex-col gap-2 font-mono">
        {history.length === 0 && (
          <div className="text-muted">No requests yet — requires ANTHROPIC_API_KEY on the server.</div>
        )}
        {history.map((h, i) => (
          <div key={i} className="border-b border-hairline pb-2">
            <div className="text-muted">you: &quot;{h.instruction}&quot;</div>
            {h.kind === "error" && <div className="text-danger">✗ error: {h.detail}</div>}
            {h.kind === "clarify" && <div className="text-accent">? {h.understood}</div>}
            {(h.kind === "done" || h.kind === "partial") && (
              <div className={h.kind === "done" ? "text-success" : "text-accent"}>
                {h.kind === "done" ? "✓" : "◐"} {h.understood}
              </div>
            )}
            {h.steps.length > 0 && (
              <ul className="mt-1 flex flex-col gap-0.5 pl-2">
                {h.steps.map((s, idx) => (
                  <li
                    key={idx}
                    className={
                      s.status === "ok"
                        ? "text-success"
                        : s.status === "failed"
                          ? "text-danger"
                          : s.status === "active"
                            ? "text-accent2"
                            : "text-muted"
                    }
                  >
                    {s.status === "ok" ? "✓" : s.status === "failed" ? "✗" : s.status === "active" ? "▸" : "•"} {s.label}
                    {s.status === "failed" && s.reason ? ` — ${s.reason}` : ""}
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
