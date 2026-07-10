import type { MotionCommand } from './types';

/**
 * Converts the LLM's raw JSON output into real MotionCommands. This is a
 * second, independent line of defense in front of the deterministic safety
 * gate in armStore — even though the backend asks Gemini for a specific
 * JSON schema, a model response is never trusted as pre-validated input.
 * Every field is checked here; anything malformed is dropped with a reason
 * rather than coerced into a best guess, so a single bad entry from the
 * model can't produce an unintended motion. `source` is always forced to
 * 'agent' regardless of what (if anything) the raw object claims.
 */

export interface RawAgentCommand {
  type?: unknown;
  deltaCm?: { x?: unknown; y?: unknown; z?: unknown };
  joint?: unknown;
  degrees?: unknown;
  key?: unknown;
}

export interface AgentResponse {
  understood: string;
  clarification: string | null;
  commands: RawAgentCommand[];
}

const VALID_JOINTS = new Set([
  'joint_1',
  'joint_2',
  'joint_3',
  'joint_4',
  'joint_5',
  'joint_6',
  'stylus_pitch',
]);

const VALID_KEYS = new Set(['1', '2', '3', '4', '5', '6']);
const MAX_NUDGE_CM = 30; // sanity cap on a single relative nudge, independent of the workspace-bounds gate
const MAX_ROTATE_DEG = 180;

export interface ValidationResult {
  command: MotionCommand | null;
  error: string | null;
}

function isFiniteNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

export function validateAgentCommand(raw: RawAgentCommand, index: number): ValidationResult {
  const tag = `command #${index + 1}`;

  if (raw.type === 'home') {
    return { command: { type: 'home', source: 'agent' }, error: null };
  }

  if (raw.type === 'touch_key') {
    if (typeof raw.key !== 'string' || !VALID_KEYS.has(raw.key)) {
      return { command: null, error: `${tag}: touch_key has invalid "key" (${JSON.stringify(raw.key)}) — must be "1".."6".` };
    }
    return { command: { type: 'touch_key', key: raw.key, source: 'agent' }, error: null };
  }

  if (raw.type === 'rotate_joint') {
    if (typeof raw.joint !== 'string' || !VALID_JOINTS.has(raw.joint)) {
      return { command: null, error: `${tag}: rotate_joint has invalid "joint" (${JSON.stringify(raw.joint)}).` };
    }
    if (!isFiniteNumber(raw.degrees)) {
      return { command: null, error: `${tag}: rotate_joint has invalid "degrees" (${JSON.stringify(raw.degrees)}).` };
    }
    if (Math.abs(raw.degrees) > MAX_ROTATE_DEG) {
      return { command: null, error: `${tag}: rotate_joint degrees ${raw.degrees}° exceeds the ${MAX_ROTATE_DEG}° single-step cap.` };
    }
    return {
      command: { type: 'rotate_joint', joint: raw.joint, deltaRad: (raw.degrees * Math.PI) / 180, source: 'agent' },
      error: null,
    };
  }

  if (raw.type === 'move_delta') {
    const d = raw.deltaCm;
    if (!d || !isFiniteNumber(d.x) || !isFiniteNumber(d.y) || !isFiniteNumber(d.z)) {
      return { command: null, error: `${tag}: move_delta has invalid "deltaCm" (${JSON.stringify(d)}).` };
    }
    if (Math.abs(d.x) > MAX_NUDGE_CM || Math.abs(d.y) > MAX_NUDGE_CM || Math.abs(d.z) > MAX_NUDGE_CM) {
      return { command: null, error: `${tag}: move_delta ${JSON.stringify(d)}cm exceeds the ${MAX_NUDGE_CM}cm single-step cap.` };
    }
    return {
      command: { type: 'move_delta', delta: { x: d.x / 100, y: d.y / 100, z: d.z / 100 }, source: 'agent' },
      error: null,
    };
  }

  return { command: null, error: `${tag}: unknown or missing "type" (${JSON.stringify(raw.type)}).` };
}

export function validateAgentCommands(raw: RawAgentCommand[]): { commands: MotionCommand[]; errors: string[] } {
  const commands: MotionCommand[] = [];
  const errors: string[] = [];
  raw.forEach((r, i) => {
    const { command, error } = validateAgentCommand(r, i);
    if (command) commands.push(command);
    if (error) errors.push(error);
  });
  return { commands, errors };
}
