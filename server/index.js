import express from 'express';
import { GoogleGenAI, Type } from '@google/genai';

const PORT = process.env.AGENT_PORT || 8787;
const apiKey = process.env.GEMINI_API_KEY;

if (!apiKey) {
  console.error(
    'GEMINI_API_KEY is not set. Copy .env.example to .env and add your key before using the agent (Phase 3B) tab.',
  );
}

const ai = apiKey ? new GoogleGenAI({ apiKey }) : null;

const JOINT_INFO = [
  { name: 'joint_1', label: 'base yaw', limitDeg: 180 },
  { name: 'joint_2', label: 'shoulder pitch', limitDeg: 120 },
  { name: 'joint_3', label: 'elbow pitch', limitDeg: 150 },
  { name: 'joint_4', label: 'forearm roll', limitDeg: 180 },
  { name: 'joint_5', label: 'wrist pitch', limitDeg: 120 },
  { name: 'joint_6', label: 'tool roll', limitDeg: 180 },
  { name: 'stylus_pitch', label: 'stylus pitch (7th joint)', limitDeg: 120 },
];

// This is deliberately NOT the full MotionCommand vocabulary — no move_to
// (absolute xyz) is exposed to the model. Every agent-issued motion is a
// small relative nudge, a rotation, a named key touch, or home. That bounds
// how much a single hallucinated command can do, independent of (and in
// addition to) the deterministic safety gate every command still passes
// through client-side before anything moves.
const RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    understood: {
      type: Type.STRING,
      description: 'One-sentence plain-language paraphrase of what you understood from the instruction.',
    },
    clarification: {
      type: Type.STRING,
      nullable: true,
      description:
        'A clarifying question to ask the operator INSTEAD of guessing, if the instruction is ambiguous, ' +
        'underspecified, or requests something outside the arm\'s abilities. Null if no clarification is needed.',
    },
    commands: {
      type: Type.ARRAY,
      description: 'Ordered list of structured commands to execute. Empty if a clarification is needed instead.',
      items: {
        type: Type.OBJECT,
        properties: {
          type: {
            type: Type.STRING,
            enum: ['move_delta', 'rotate_joint', 'touch_key', 'home'],
          },
          deltaCm: {
            type: Type.OBJECT,
            nullable: true,
            description: 'For move_delta only: relative nudge in centimeters, in the base_link frame.',
            properties: { x: { type: Type.NUMBER }, y: { type: Type.NUMBER }, z: { type: Type.NUMBER } },
          },
          joint: {
            type: Type.STRING,
            nullable: true,
            description: 'For rotate_joint only: one of ' + JOINT_INFO.map((j) => j.name).join(', '),
          },
          degrees: {
            type: Type.NUMBER,
            nullable: true,
            description: 'For rotate_joint only: signed degrees to rotate by.',
          },
          key: {
            type: Type.STRING,
            nullable: true,
            description: 'For touch_key only: one of "1".."6".',
          },
        },
        required: ['type'],
      },
    },
  },
  required: ['understood', 'commands'],
};

function buildSystemInstruction(state, keyPanel) {
  const jointLines = JOINT_INFO.map(
    (j) => `  - ${j.name} (${j.label}): mechanical limit ±${j.limitDeg}°`,
  ).join('\n');
  const keyLines = Object.entries(keyPanel?.keys ?? {})
    .map(([k, p]) => `  - key "${k}": x=${p.x}m, y=${p.y}m, z=${p.z}m`)
    .join('\n');

  return `You are the reasoning layer for a 6-DOF (7-actuated-joint) industrial robotic arm simulator, translating a human operator's free-form spoken or typed instruction into a small set of structured motion commands.

ARM MODEL — 7 revolute joints in series, base to tip:
${jointLines}

KEY PANEL — 6 fixed keys the stylus can touch (approach from above, -z):
${keyLines}

CURRENT STATE:
  - Stylus tip position: x=${state.tipPosition.x.toFixed(3)}m, y=${state.tipPosition.y.toFixed(3)}m, z=${state.tipPosition.z.toFixed(3)}m
  - The panel is roughly in the +X direction from the base; +Y is to the arm's left; +Z is up.

YOUR JOB:
1. Read the instruction. Decompose it into zero or more of these four command types: move_delta (relative nudge, in centimeters), rotate_joint (signed degrees), touch_key (by key label "1".."6"), home (return to the ready pose). There is no "move to absolute coordinate" command available to you — express everything as a relative nudge from the arm's current position, a rotation, or a named key touch.
2. If the instruction is ambiguous, underspecified (e.g. "press it" with no key named), or asks for something physically impossible for this arm, do NOT guess — set "clarification" to a short, specific question and leave "commands" empty.
3. If you understood it, set "understood" to a one-sentence paraphrase and fill "commands" with the ordered steps.
4. You are NOT responsible for verifying reachability or joint limits — every command you produce still passes through a separate deterministic safety check before anything moves, and will be rejected there if it's invalid. Your job is translation and, when genuinely unclear, asking — not enforcement.
5. Keep "understood" and "clarification" short — they'll be read aloud to the operator.`;
}

const app = express();
app.use(express.json());

app.post('/api/agent', async (req, res) => {
  if (!ai) {
    res.status(503).json({ error: 'Server is missing GEMINI_API_KEY.' });
    return;
  }

  const { instruction, state, keyPanel, history } = req.body ?? {};
  if (typeof instruction !== 'string' || !instruction.trim()) {
    res.status(400).json({ error: 'Missing "instruction" string in request body.' });
    return;
  }
  if (!state?.tipPosition || !keyPanel?.keys) {
    res.status(400).json({ error: 'Missing "state.tipPosition" or "keyPanel.keys" in request body.' });
    return;
  }

  try {
    const historyText = Array.isArray(history) && history.length
      ? '\n\nRECENT CONVERSATION (oldest first):\n' +
        history.map((h) => `  ${h.role}: ${h.text}`).join('\n')
      : '';

    const response = await ai.models.generateContent({
      model: 'gemini-2.0-flash',
      contents: `${instruction}${historyText}`,
      config: {
        systemInstruction: buildSystemInstruction(state, keyPanel),
        responseMimeType: 'application/json',
        responseSchema: RESPONSE_SCHEMA,
        temperature: 0.2,
      },
    });

    const text = response.text;
    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch {
      res.status(502).json({ error: 'Model did not return valid JSON.', raw: text });
      return;
    }

    res.json(parsed);
  } catch (err) {
    console.error('Agent request failed:', err);
    res.status(err?.status && Number.isInteger(err.status) ? err.status : 500).json({ error: extractCleanMessage(err) });
  }
});

// The SDK's ApiError.message is often the raw upstream JSON error body
// stringified (e.g. `{"error":{"message":"...","status":"RESOURCE_EXHAUSTED"}}`).
// Pull out just the human-readable message so the UI shows a sentence, not
// a JSON dump the operator has to squint at during a demo.
function extractCleanMessage(err) {
  const raw = err instanceof Error ? err.message : String(err);
  try {
    const parsed = JSON.parse(raw);
    if (parsed?.error?.message) return parsed.error.message;
  } catch {
    // not JSON — fall through and use the raw string
  }
  return raw;
}

app.listen(PORT, () => {
  console.log(`Agent proxy listening on http://localhost:${PORT}`);
});
