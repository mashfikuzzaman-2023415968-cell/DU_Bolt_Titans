import { z } from "zod";
import { JOINT_NAMES } from "@/lib/urdf/jointNames";

/**
 * Phase 3B (optional bonus) — agentic natural-language control.
 *
 * A single free-form instruction can decompose into an ORDERED SEQUENCE of
 * motion steps ("nudge toward the panel and tap key 5 twice" -> one jog then
 * two touchKey steps). The reasoning layer returns that plan; the client runs
 * each step through the exact same dispatchCommand() -> Zod validation ->
 * deterministic safety gate -> IK path as every other input source. The LLM
 * never moves the arm directly and has no authority to skip validation.
 *
 * This file is deliberately TWO layers:
 *   1. A loose "superset" shape (AgentStep / AGENT_RESPONSE_JSON_SCHEMA) that
 *      only makes the model's tool output structurally parseable — every
 *      step type shares one flat object with optional fields, which is far
 *      more reliable to constrain than a discriminated union.
 *   2. The STRICT per-step re-validation, which is NOT here — it's
 *      lib/commands/schema.ts's MotionCommandSchema, applied inside
 *      dispatchCommand(). A structurally-valid step is still rejected there
 *      if it's out of range, unreachable, or references an unknown key/joint.
 *      This file is a parse boundary, not the safety boundary.
 */

const LooseVec3 = z.object({
  x: z.number().optional(),
  y: z.number().optional(),
  z: z.number().optional(),
});

export const AgentStepSchema = z.object({
  type: z.enum(["moveTo", "jog", "rotateJoint", "touchKey"]),
  target: LooseVec3.optional(),
  delta: LooseVec3.optional(),
  joint: z.string().optional(),
  deltaDeg: z.number().optional(),
  key: z.string().optional(),
});
export type AgentStep = z.infer<typeof AgentStepSchema>;

export const AgentResponseSchema = z.object({
  clarificationNeeded: z.boolean(),
  clarificationQuestion: z.string().optional(),
  understoodSummary: z.string(),
  steps: z.array(AgentStepSchema),
});
export type AgentResponse = z.infer<typeof AgentResponseSchema>;

/**
 * JSON Schema handed to Claude as the forced tool's input_schema. Flat
 * superset (one object, optional fields) rather than a discriminated union —
 * structured tool output constrains far more reliably against this shape.
 * Kept in lockstep with AgentResponseSchema above; lib/agent/schema.test.ts
 * fails if the two drift apart.
 */
export const AGENT_RESPONSE_JSON_SCHEMA = {
  type: "object",
  properties: {
    clarificationNeeded: {
      type: "boolean",
      description:
        "True if the instruction is too ambiguous to act on (e.g. 'press it a few times' with no count, or an unrecognized direction). When true, leave steps empty and fill clarificationQuestion.",
    },
    clarificationQuestion: {
      type: "string",
      description: "The specific question to ask the operator when clarificationNeeded is true; empty string otherwise.",
    },
    understoodSummary: {
      type: "string",
      description: "A short, natural-language restatement of what you're about to do (or what's unclear), suitable to read back aloud to the operator.",
    },
    steps: {
      type: "array",
      description: "The ordered motion steps to execute. Empty when clarification is needed or nothing is actionable.",
      items: {
        type: "object",
        properties: {
          type: { type: "string", enum: ["moveTo", "jog", "rotateJoint", "touchKey"] },
          target: {
            type: "object",
            description: "Absolute (x,y,z) position in meters, base frame. moveTo only.",
            properties: { x: { type: "number" }, y: { type: "number" }, z: { type: "number" } },
            required: ["x", "y", "z"],
          },
          delta: {
            type: "object",
            description: "Relative (x,y,z) nudge in meters from the current tip position. jog only.",
            properties: { x: { type: "number" }, y: { type: "number" }, z: { type: "number" } },
          },
          joint: { type: "string", enum: [...JOINT_NAMES], description: "rotateJoint only." },
          deltaDeg: { type: "number", description: "Relative joint rotation in degrees. rotateJoint only." },
          key: { type: "string", enum: ["1", "2", "3", "4", "5", "6"], description: "touchKey only." },
        },
        required: ["type"],
      },
    },
  },
  required: ["clarificationNeeded", "understoodSummary", "steps"],
} as const;

/**
 * Reshapes one loosely-typed AgentStep into the raw object dispatchCommand()
 * expects, tagged source:"agent". Deliberately does NOT validate — if the
 * model omitted a required field, the resulting object simply fails the
 * strict MotionCommandSchema downstream and is rejected exactly like any
 * other malformed command.
 */
export function mapStepToRawCommand(step: AgentStep): unknown {
  const source = "agent";
  switch (step.type) {
    case "moveTo":
      return { type: "moveTo", target: step.target, source };
    case "jog":
      return { type: "jog", delta: step.delta ?? {}, source };
    case "rotateJoint":
      return { type: "rotateJoint", joint: step.joint, deltaDeg: step.deltaDeg, source };
    case "touchKey":
      return { type: "touchKey", key: step.key, source };
    default:
      return { type: step.type, source }; // guaranteed to fail validation
  }
}

export const AGENT_SYSTEM_PROMPT = `You are the reasoning layer for a 6-DOF (plus stylus-pitch) robotic arm simulator used in an industrial testing context. You convert a free-form, possibly multi-step or ambiguous, spoken or typed instruction into an ORDERED SEQUENCE of structured motion steps.

You do not control the arm directly. Every step you produce is re-validated by a deterministic safety gate (reachability, joint limits, workspace bounds) before anything moves — you cannot bypass it and should not try. Your only job is to interpret intent correctly.

Available step types (use these exact field names):
- { "type": "moveTo", "target": { "x": number, "y": number, "z": number } } — absolute position in meters, arm base frame.
- { "type": "jog", "delta": { "x"?: number, "y"?: number, "z"?: number } } — relative nudge in meters from the current tip position. For vague quantities ("a bit", "a couple centimeters"), use small values in the 0.01–0.03 range; never guess large numbers for vague phrasing.
- { "type": "rotateJoint", "joint": string, "deltaDeg": number } — relative joint rotation in degrees. Valid joints: ${JOINT_NAMES.join(", ")} (joint_1 = base yaw, joint_2 = shoulder, joint_3 = elbow, joint_4 = forearm roll, joint_5 = wrist pitch, joint_6 = tool roll).
- { "type": "touchKey", "key": "1"|"2"|"3"|"4"|"5"|"6" } — autonomously touch one numbered key on the fixed 6-key test panel. The panel sits in front of the base along +X. You do NOT need coordinates — just the key number.

Spatial reference convention (apply to ANY phrasing, not just these exact words):
  "toward the panel" / "closer" / "forward"  -> positive X jog
  "away from the panel" / "back off" / "retreat" / "backward" -> negative X jog
  "up" / "raise" / "lift"   -> positive Z jog
  "down" / "lower" / "drop" -> negative Z jog
  "left" / "right"          -> positive / negative Y jog (from the arm's own base-frame perspective, not the viewer's)
Treat any synonym or informal phrasing for these six directions the same way.

Repetition convention (apply to ANY phrasing, not just "twice"):
  If asked to do something N times ("twice", "three times", "again", "once more", "repeat that"), emit N separate step objects — the schema has no count field, so repeated array entries are the only correct representation.

Rules:
1. Break multi-step instructions into an ordered "steps" array, applying the conventions above to whatever phrasing you encounter. E.g. "nudge toward the panel and tap key 5 twice" -> one jog (+X) then two touchKey "5" steps; so does "push it forward a bit and hit five, five".
2. If the instruction is genuinely ambiguous or missing information needed to act (e.g. "touch the key" with no number, or an unrecognized direction), do NOT guess: set clarificationNeeded to true, leave steps empty, and provide a specific clarificationQuestion.
3. Convert cm/mm to meters ("5 cm" -> 0.05).
4. Always fill understoodSummary with a short, natural restatement of what you're doing (or what's unclear) — it will be read back aloud to the operator.
5. Never invent a step type outside the four above, and never try to reason about reachability yourself — the deterministic gate does that.`;
