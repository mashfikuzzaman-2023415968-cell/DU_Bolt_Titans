import { dispatchCommand } from "@/lib/commands/commandBus";
import { AgentStep, mapStepToRawCommand } from "./schema";

export interface StepResult {
  step: AgentStep;
  ok: boolean;
  reason?: string;
}

export interface DispatchAgentOptions {
  /** Called with the index of a step just before it's dispatched (for live UI). */
  onStepStart?: (index: number) => void;
  /** Called after each step resolves, with its result (for live UI). */
  onStepDone?: (index: number, result: StepResult) => void;
  /** Polled before each step; return true to stop the sequence early. */
  shouldAbort?: () => boolean;
}

/**
 * Runs each agent-proposed step through the EXACT SAME dispatchCommand() used
 * by dashboard/joystick/keyboard/voice/autopilot — Zod validation + safety
 * gate + IK, unchanged.
 *
 * Awaits each step in turn. This matters here specifically: dispatchCommand is
 * async because a successful command animates the arm into the solved pose,
 * and animate.ts supersedes any in-flight animation for the same robot. If we
 * fired the steps without awaiting, every step but the last would be visually
 * cancelled the instant the next began. Awaiting makes a multi-step agent plan
 * play out as a smooth, watchable sequence — and lets us stop cleanly at the
 * first step that fails, reporting exactly which one and why (per the Phase 3B
 * requirement).
 */
export async function dispatchAgentSteps(
  steps: AgentStep[],
  options: DispatchAgentOptions = {},
): Promise<StepResult[]> {
  const results: StepResult[] = [];
  for (let i = 0; i < steps.length; i++) {
    if (options.shouldAbort?.()) break;
    options.onStepStart?.(i);

    const raw = mapStepToRawCommand(steps[i]);
    const outcome = await dispatchCommand(raw);
    const result: StepResult = { step: steps[i], ok: outcome.ok, reason: outcome.reason };

    results.push(result);
    options.onStepDone?.(i, result);
    if (!result.ok) break; // stop at the first failing step rather than plowing on
  }
  return results;
}

/**
 * One-line, speakable/readable summary of how a plan went — used both for the
 * text-to-speech readback and the on-screen history entry.
 */
export function summarizeResults(understoodSummary: string, results: StepResult[]): string {
  if (results.length === 0) return understoodSummary;
  const failedIndex = results.findIndex((r) => !r.ok);
  if (failedIndex === -1) {
    return `Done. ${understoodSummary}`;
  }
  const reason = results[failedIndex].reason ?? "rejected by the safety gate";
  return `Completed ${failedIndex} of ${results.length} step${results.length === 1 ? "" : "s"}, then stopped: ${reason}`;
}

/** Short human label for one step — for the per-step progress list in the UI. */
export function describeStep(step: AgentStep): string {
  switch (step.type) {
    case "moveTo":
      return step.target
        ? `move to (${step.target.x ?? 0}, ${step.target.y ?? 0}, ${step.target.z ?? 0})`
        : "move to target";
    case "jog": {
      const d = step.delta ?? {};
      const parts = [
        d.x ? `x ${d.x > 0 ? "+" : ""}${d.x}` : null,
        d.y ? `y ${d.y > 0 ? "+" : ""}${d.y}` : null,
        d.z ? `z ${d.z > 0 ? "+" : ""}${d.z}` : null,
      ].filter(Boolean);
      return `jog ${parts.join(", ") || "(no delta)"}`;
    }
    case "rotateJoint":
      return `rotate ${step.joint ?? "?"} by ${step.deltaDeg ?? 0}°`;
    case "touchKey":
      return `touch key ${step.key ?? "?"}`;
    default:
      return step.type;
  }
}
