import type { MotionCommand, Vec3 } from './types';
import { VOICE_MOVE_STEP_M } from './constants';

/**
 * Deterministic, fixed-keyword voice command parser — this is the required
 * Phase 3 baseline, distinct from (and a prerequisite for) the optional
 * Phase 3B agentic layer. No LLM involved: plain regex/keyword matching
 * over a transcript, same as a hand-written grammar. Anything that doesn't
 * match a known pattern is reported back as unrecognized rather than
 * guessed at.
 */

const DIRECTION_DELTA: Record<string, Vec3> = {
  up: { x: 0, y: 0, z: 1 },
  down: { x: 0, y: 0, z: -1 },
  left: { x: 0, y: -1, z: 0 },
  right: { x: 0, y: 1, z: 0 },
  forward: { x: 1, y: 0, z: 0 },
  back: { x: -1, y: 0, z: 0 },
};

const JOINT_ALIASES: Record<string, string> = {
  base: 'joint_1',
  shoulder: 'joint_2',
  elbow: 'joint_3',
  forearm: 'joint_4',
  wrist: 'joint_5',
  tool: 'joint_6',
  stylus: 'stylus_pitch',
};

export interface VoiceParseResult {
  command: MotionCommand | null;
  interpretation: string;
}

export function parseVoiceCommand(raw: string): VoiceParseResult {
  const text = raw.trim().toLowerCase();
  if (!text) {
    return { command: null, interpretation: 'Heard nothing.' };
  }

  if (/\b(go\s+)?home\b|\breset\b|\bneutral\s+pose\b/.test(text)) {
    return { command: { type: 'home', source: 'voice' }, interpretation: 'Return to home pose.' };
  }

  const moveMatch = text.match(
    /\bmove\s+(up|down|left|right|forward|back(?:ward)?)(?:\s+([\d.]+)\s*(cm|centimeters?|mm|millimeters?)?)?/,
  );
  if (moveMatch) {
    const dir = moveMatch[1].replace('backward', 'back');
    const base = DIRECTION_DELTA[dir];
    let magnitudeM = VOICE_MOVE_STEP_M;
    if (moveMatch[2]) {
      const val = parseFloat(moveMatch[2]);
      const unit = moveMatch[3] ?? 'cm';
      magnitudeM = unit.startsWith('mm') ? val / 1000 : val / 100;
    }
    const delta = { x: base.x * magnitudeM, y: base.y * magnitudeM, z: base.z * magnitudeM };
    return {
      command: { type: 'move_delta', delta, source: 'voice' },
      interpretation: `Move ${dir} ${(magnitudeM * 1000).toFixed(0)}mm.`,
    };
  }

  const rotateMatch = text.match(
    /\brotate\s+(base|shoulder|elbow|forearm|wrist|tool|stylus)\s+([\d.]+)\s*deg(?:rees?)?(?:\s+(clockwise|counterclockwise|ccw|cw))?/,
  );
  if (rotateMatch) {
    const jointName = JOINT_ALIASES[rotateMatch[1]];
    let degrees = parseFloat(rotateMatch[2]);
    const dirWord = rotateMatch[3];
    if (dirWord && !/counter|ccw/.test(dirWord)) {
      degrees = -degrees;
    }
    const rad = (degrees * Math.PI) / 180;
    return {
      command: { type: 'rotate_joint', joint: jointName, deltaRad: rad, source: 'voice' },
      interpretation: `Rotate ${rotateMatch[1]} ${Math.abs(degrees).toFixed(0)}°${dirWord ? ` ${dirWord}` : ''}.`,
    };
  }

  const touchMatch = text.match(/\b(?:touch|press|tap)\s+(?:key\s+)?(\d)\b/);
  if (touchMatch) {
    return {
      command: { type: 'touch_key', key: touchMatch[1], source: 'voice' },
      interpretation: `Touch key ${touchMatch[1]}.`,
    };
  }

  return { command: null, interpretation: `Didn't recognize "${raw}" — try "move up", "rotate base 30 degrees", or "touch key 3".` };
}
