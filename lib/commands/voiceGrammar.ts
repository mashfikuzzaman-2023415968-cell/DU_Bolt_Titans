import { JOINT_NAMES } from "@/lib/urdf/jointNames";
import { MotionCommand } from "./schema";

/**
 * Deterministic (non-LLM) keyword -> MotionCommand parser for Phase 3
 * baseline voice control. Fixed grammar only — an optional Phase 3B
 * agentic layer would be a separate addition on top of this later, not a
 * replacement for it.
 *
 * Every command this returns still goes through dispatchCommand() ->
 * MotionCommandSchema.safeParse() -> checkTargetSafety(), identically to
 * joystick/keyboard input. This file only proposes a command; it has no
 * authority to move the arm on its own.
 */

// TypeScript's built-in Omit<T, K> does not distribute over a union type —
// for a discriminated union like MotionCommand, Omit<MotionCommand, "source">
// collapses each variant's fields incorrectly (e.g. loses "key" on the
// touchKey variant), which fails to typecheck when constructing a specific
// variant below. This distributive version fixes that.
type DistributiveOmit<T, K extends keyof any> = T extends any ? Omit<T, K> : never;

const DEFAULT_JOG_STEP_M = 0.02;    // 20mm per bare "move up" style command
const DEFAULT_ROTATE_STEP_DEG = 15; // used when no explicit degree is spoken

// direction word -> jog delta. Matches the keyboard legend:
// W/S or ↑/↓ = jog Y, A/D or ←/→ = jog X, Q/E = jog Z.
const DIRECTION_DELTA: Record<string, { x?: number; y?: number; z?: number }> = {
  up:       { z:  1 },
  down:     { z: -1 },
  right:    { x:  1 },
  left:     { x: -1 },
  forward:  { y:  1 },
  backward: { y: -1 },
  back:     { y: -1 },
};

// named-joint word -> actual URDF joint name (fixed mapping)
const JOINT_ALIASES: Record<string, string> = {
  base: "joint_1",
  shoulder: "joint_2",
  elbow: "joint_3",
  forearm: "joint_4",
  wrist: "joint_5",
  tool: "joint_6",
  stylus: "stylus_pitch",
};

export interface VoiceParseResult {
  command: DistributiveOmit<MotionCommand, "source"> | null;
  understood: string; // human-readable echo for the transcript/log panel
  error?: string;      // present when command is null
}

function extractNumber(text: string): number | null {
  const m = text.match(/(-?\d+(\.\d+)?)/);
  return m ? parseFloat(m[1]) : null;
}

export function parseVoiceCommand(rawTranscript: string): VoiceParseResult {
  const text = rawTranscript.trim().toLowerCase();

  if (!text) {
    return { command: null, understood: "", error: "empty transcript" };
  }

  // --- "touch/press [key] N" -----------------------------------------
  const keyMatch = text.match(/\b(?:touch|press)\b.*?\b(?:key\s*)?([1-6])\b/);
  if (keyMatch) {
    const key = keyMatch[1] as "1" | "2" | "3" | "4" | "5" | "6";
    return { command: { type: "touchKey", key }, understood: `touch key ${key}` };
  }

  // --- "rotate <alias> [by] N degrees [left|right]" -------------------
  const rotateMatch = text.match(
    /\brotate\s+(base|shoulder|elbow|forearm|wrist|tool|stylus)\b(.*)/,
  );
  if (rotateMatch) {
    const alias = rotateMatch[1];
    const rest = rotateMatch[2] ?? "";
    const joint = JOINT_ALIASES[alias];
    const magnitude = extractNumber(rest) ?? DEFAULT_ROTATE_STEP_DEG;
    const negative = /\bleft|ccw|counter/.test(rest);
    const deltaDeg = negative ? -Math.abs(magnitude) : Math.abs(magnitude);
    return {
      command: { type: "rotateJoint", joint: joint as (typeof JOINT_NAMES)[number], deltaDeg },
      understood: `rotate ${alias} by ${deltaDeg}°`,
    };
  }

  // --- "move <direction> [by] [N] [cm|mm]" -----------------------------
  const moveMatch = text.match(/\bmove\s+(up|down|left|right|forward|backward|back)\b(.*)/);
  if (moveMatch) {
    const dirWord = moveMatch[1];
    const rest = moveMatch[2] ?? "";
    const dir = DIRECTION_DELTA[dirWord];
    const spokenNumber = extractNumber(rest);

    let stepM = DEFAULT_JOG_STEP_M;
    if (spokenNumber !== null) {
      const isMm = /\bmm|millimeter/.test(rest);
      stepM = isMm ? spokenNumber / 1000 : spokenNumber / 100; // default unit: cm
    }

    const delta = {
      x: dir.x ? dir.x * stepM : undefined,
      y: dir.y ? dir.y * stepM : undefined,
      z: dir.z ? dir.z * stepM : undefined,
    };

    return { command: { type: "jog", delta }, understood: `move ${dirWord} ${(stepM * 1000).toFixed(0)}mm` };
  }

  return { command: null, understood: text, error: `didn't recognize a command in: "${text}"` };
}
