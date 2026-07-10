import { dispatchCommand } from "@/lib/commands/commandBus";
import { AgentStep, mapStepToRawCommand } from "./schema";

export interface StepResult {
  step: AgentStep;
  ok: boolean;
  reason?: string;
}

/**
 * Runs each agent-proposed step through the EXACT SAME dispatchCommand()
 * used by dashboard/joystick/keyboard/voice â€” schema validation + safety
 * gate + IK, unchanged. Stops at the first failing step rather than
 * continuing blindly, and reports exactly which step failed and why, per
 * the Phase 3B requirement.
 */
export function dispatchAgentSteps(steps: AgentStep[]): StepResult[] {
  const results: StepResult[] = [];
  for (const step of steps) {
    const raw = mapStepToRawCommand(step);
    const result = dispatchCommand(raw);
    results.push({ step, ok: result.ok, reason: result.reason });
    if (!result.ok) break;
  }
  return results;
}

export function summarizeResults(understoodSummary: string, results: StepResult[]): string {
  if (results.length === 0) return understoodSummary;
  const failedIndex = results.findIndex((r) => !r.ok);
  if (failedIndex === -1) {
    return `Done. ${understoodSummary}`;
  }
  return `Completed ${failedIndex} of ${results.length} step(s), then stopped: ${results[failedIndex].reason}`;
}