import { JOINT_NAMES } from "@/lib/urdf/jointNames";

/**
 * The JSON Schema handed to Gemini's responseSchema config. This constrains
 * the model's output structurally â€” it cannot return prose or a malformed
 * shape, only this schema. This is intentionally a flat "superset" shape
 * (not a discriminated union) because Gemini's schema support is a subset
 * of full JSON Schema and this is more reliable in practice.
 *
 * IMPORTANT: this schema being valid does NOT mean the resulting command is
 * safe or executable â€” every step still gets re-mapped into our existing
 * MotionCommand shape and passed through dispatchCommand(), which re-validates
 * with Zod and runs the deterministic safety gate. This file only makes the
 * LLM's raw output structurally parseable; it is not the safety boundary.
 */
export const AGENT_RESPONSE_SCHEMA = {
  type: "object",
  properties: {
    clarificationNeeded: { type: "boolean" },
    clarificationQuestion: { type: "string" },
    understoodSummary: { type: "string" },
    steps: {
      type: "array",
      items: {
        type: "object",
        properties: {
          type: {
            type: "string",
            enum: ["moveTo", "jog", "rotateJoint", "touchKey"],
          },
          target: {
            type: "object",
            properties: {
              x: { type: "number" },
              y: { type: "number" },
              z: { type: "number" },
            },
          },
          delta: {
            type: "object",
            properties: {
              x: { type: "number" },
              y: { type: "number" },
              z: { type: "number" },
            },
          },
          joint: { type: "string", enum: JOINT_NAMES as unknown as string[] },
          deltaDeg: { type: "number" },
          key: { type: "string", enum: ["1", "2", "3", "4", "5", "6"] },
        },
        required: ["type"],
      },
    },
  },
  required: ["clarificationNeeded", "understoodSummary", "steps"],
};

export interface AgentStep {
  type: "moveTo" | "jog" | "rotateJoint" | "touchKey";
  target?: { x: number; y: number; z: number };
  delta?: { x?: number; y?: number; z?: number };
  joint?: string;
  deltaDeg?: number;
  key?: string;
}

export interface AgentResponse {
  clarificationNeeded: boolean;
  clarificationQuestion?: string;
  understoodSummary: string;
  steps: AgentStep[];
}

/**
 * Reshapes one loosely-typed AgentStep into the raw object dispatchCommand()
 * expects. Deliberately does NOT validate here â€” dispatchCommand's Zod
 * parse is the single validation choke point, same as every other input
 * source (joystick/keyboard/voice). If the LLM left out a required field,
 * this will produce an object that fails MotionCommandSchema and gets
 * rejected downstream exactly like any other malformed command.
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
      return { type: step.type, source }; // guaranteed to fail schema validation
  }
}