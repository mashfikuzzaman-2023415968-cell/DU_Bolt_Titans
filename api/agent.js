import Anthropic from '@anthropic-ai/sdk';

// Vercel Serverless Function for POST /api/agent (Phase 3B).
//
// This is the production equivalent of server/index.js's one route: locally
// that Express server runs on :8787 and Vite proxies /api to it, but Vercel
// has no long-running server — a file at /api/agent.js is served as a
// serverless function at the same /api/agent path the frontend already
// fetches. The logic below is a 1:1 port so the deployed agent behaves
// exactly like it does in local dev.
//
// ANTHROPIC_API_KEY must be set as a Vercel Environment Variable (Project
// Settings -> Environment Variables) — it is read server-side only and never
// shipped to the browser.

const apiKey = process.env.ANTHROPIC_API_KEY;
const anthropic = apiKey ? new Anthropic({ apiKey }) : null;

// Claude Haiku 4.5 — fast/cheap tier, right for a single low-latency
// intent-parse per utterance.
const MODEL = 'claude-haiku-4-5-20251001';

const JOINT_INFO = [
  { name: 'joint_1', label: 'base yaw', limitDeg: 180 },
  { name: 'joint_2', label: 'shoulder pitch', limitDeg: 120 },
  { name: 'joint_3', label: 'elbow pitch', limitDeg: 150 },
  { name: 'joint_4', label: 'forearm roll', limitDeg: 180 },
  { name: 'joint_5', label: 'wrist pitch', limitDeg: 120 },
  { name: 'joint_6', label: 'tool roll', limitDeg: 180 },
  { name: 'stylus_pitch', label: 'stylus pitch (7th joint)', limitDeg: 120 },
];

const AGENT_TOOL = {
  name: 'emit_motion_plan',
  description: 'Return the structured motion plan (or a clarifying question) for the robotic arm.',
  input_schema: {
    type: 'object',
    properties: {
      understood: {
        type: 'string',
        description: 'One-sentence plain-language paraphrase of what you understood from the instruction.',
      },
      clarification: {
        type: ['string', 'null'],
        description:
          'A clarifying question to ask the operator INSTEAD of guessing, if the instruction is ambiguous, ' +
          'underspecified, or requests something outside the arm\'s abilities. Null if no clarification is needed.',
      },
      commands: {
        type: 'array',
        description: 'Ordered list of structured commands to execute. Empty if a clarification is needed instead.',
        items: {
          type: 'object',
          properties: {
            type: { type: 'string', enum: ['move_delta', 'rotate_joint', 'touch_key', 'home'] },
            deltaCm: {
              type: 'object',
              description: 'For move_delta only: relative nudge in centimeters, in the base_link frame.',
              properties: { x: { type: 'number' }, y: { type: 'number' }, z: { type: 'number' } },
            },
            joint: {
              type: 'string',
              description: 'For rotate_joint only: one of ' + JOINT_INFO.map((j) => j.name).join(', '),
            },
            degrees: { type: 'number', description: 'For rotate_joint only: signed degrees to rotate by.' },
            key: { type: 'string', description: 'For touch_key only: one of "1".."6".' },
          },
          required: ['type'],
        },
      },
    },
    required: ['understood', 'commands'],
  },
};

function buildSystemPrompt(state, keyPanel) {
  const jointLines = JOINT_INFO.map((j) => `  - ${j.name} (${j.label}): mechanical limit ±${j.limitDeg}°`).join('\n');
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
5. Keep "understood" and "clarification" short — they'll be read aloud to the operator.
6. You MUST call the emit_motion_plan tool with your response. Never respond in plain text.`;
}

// The SDK's APIError.message is sometimes the raw upstream JSON error body
// stringified. Pull out just the human-readable message so the UI shows a
// sentence, not a JSON dump.
function extractCleanMessage(err) {
  const raw = err?.error?.error?.message ?? (err instanceof Error ? err.message : String(err));
  try {
    const parsed = JSON.parse(raw);
    if (parsed?.error?.message) return parsed.error.message;
  } catch {
    // not JSON — fall through and use the raw string
  }
  return raw;
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed — use POST.' });
    return;
  }
  if (!anthropic) {
    res.status(503).json({ error: 'Server is missing ANTHROPIC_API_KEY.' });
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
      ? '\n\nRECENT CONVERSATION (oldest first):\n' + history.map((h) => `  ${h.role}: ${h.text}`).join('\n')
      : '';

    const response = await anthropic.messages.create({
      model: MODEL,
      max_tokens: 1024,
      system: buildSystemPrompt(state, keyPanel),
      messages: [{ role: 'user', content: `${instruction}${historyText}` }],
      tools: [AGENT_TOOL],
      tool_choice: { type: 'tool', name: 'emit_motion_plan' },
    });

    const toolUse = response.content.find((b) => b.type === 'tool_use');
    if (!toolUse) {
      res.status(502).json({ error: 'Model returned no structured output.' });
      return;
    }

    res.json(toolUse.input);
  } catch (err) {
    console.error('Agent request failed:', err);
    res.status(err?.status && Number.isInteger(err.status) ? err.status : 500).json({ error: extractCleanMessage(err) });
  }
}
