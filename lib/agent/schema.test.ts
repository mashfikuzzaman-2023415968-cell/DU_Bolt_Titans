import { describe, expect, it } from "vitest";
import { AgentResponseSchema, AGENT_RESPONSE_JSON_SCHEMA, mapStepToRawCommand } from "./schema";
import { MotionCommandSchema } from "@/lib/commands/schema";

// These tests don't call Claude — they exercise the parse boundary between
// untrusted model output and dispatchCommand: the envelope Zod schema, the
// tool JSON schema kept in lockstep with it, and mapStepToRawCommand's handoff
// into the STRICT MotionCommandSchema (the real validation + safety boundary).

describe("AgentResponseSchema (multi-step envelope)", () => {
  it("accepts a well-formed multi-step plan", () => {
    const result = AgentResponseSchema.safeParse({
      clarificationNeeded: false,
      clarificationQuestion: "",
      understoodSummary: "nudging forward, then tapping key 5 twice",
      steps: [
        { type: "jog", delta: { x: 0.02 } },
        { type: "touchKey", key: "5" },
        { type: "touchKey", key: "5" },
      ],
    });
    expect(result.success).toBe(true);
  });

  it("accepts a clarification response with no steps", () => {
    const result = AgentResponseSchema.safeParse({
      clarificationNeeded: true,
      clarificationQuestion: "How many times would you like key 5 pressed?",
      understoodSummary: "not sure how many presses",
      steps: [],
    });
    expect(result.success).toBe(true);
  });

  it("rejects a response missing required fields", () => {
    const result = AgentResponseSchema.safeParse({
      understoodSummary: "incomplete",
    });
    expect(result.success).toBe(false);
  });

  it("rejects malformed shapes entirely (e.g. a bare string)", () => {
    const result = AgentResponseSchema.safeParse("just a string, not an object");
    expect(result.success).toBe(false);
  });

  it("rejects a step with an unknown type", () => {
    const result = AgentResponseSchema.safeParse({
      clarificationNeeded: false,
      understoodSummary: "bogus",
      steps: [{ type: "teleport" }],
    });
    expect(result.success).toBe(false);
  });
});

describe("mapStepToRawCommand -> strict MotionCommandSchema", () => {
  it("maps a valid touchKey step to a command that passes strict validation", () => {
    const raw = mapStepToRawCommand({ type: "touchKey", key: "3" });
    expect(MotionCommandSchema.safeParse(raw).success).toBe(true);
  });

  it("maps a valid jog step (partial delta) to a command that passes strict validation", () => {
    const raw = mapStepToRawCommand({ type: "jog", delta: { z: 0.03 } });
    expect(MotionCommandSchema.safeParse(raw).success).toBe(true);
  });

  it("produces a command that FAILS strict validation for an out-of-range key", () => {
    // The loose envelope allows any string key; the strict downstream schema
    // (the real safety boundary) is what rejects a key the panel doesn't have.
    const raw = mapStepToRawCommand({ type: "touchKey", key: "9" });
    expect(MotionCommandSchema.safeParse(raw).success).toBe(false);
  });

  it("produces a command that FAILS strict validation for an unknown joint", () => {
    const raw = mapStepToRawCommand({ type: "rotateJoint", joint: "claw", deltaDeg: 10 });
    expect(MotionCommandSchema.safeParse(raw).success).toBe(false);
  });

  it("produces a command that FAILS strict validation when moveTo is missing its target", () => {
    const raw = mapStepToRawCommand({ type: "moveTo" });
    expect(MotionCommandSchema.safeParse(raw).success).toBe(false);
  });
});

describe("AGENT_RESPONSE_JSON_SCHEMA structural sanity", () => {
  it("declares the same top-level required fields as the Zod schema", () => {
    expect(AGENT_RESPONSE_JSON_SCHEMA.required).toEqual([
      "clarificationNeeded",
      "understoodSummary",
      "steps",
    ]);
  });

  it("constrains steps to the four MotionCommand-compatible types", () => {
    expect(AGENT_RESPONSE_JSON_SCHEMA.properties.steps.items.properties.type.enum).toEqual([
      "moveTo",
      "jog",
      "rotateJoint",
      "touchKey",
    ]);
  });

  it("each step requires at least a type", () => {
    expect(AGENT_RESPONSE_JSON_SCHEMA.properties.steps.items.required).toEqual(["type"]);
  });
});
