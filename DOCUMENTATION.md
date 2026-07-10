# Updated Documentation — DU_Bolt_Titans

Techathon Nationals, **Final Round** ("Dry Run"). This document addresses the
Final-Round *Updated Documentation* checklist. For the full project overview,
architecture, setup, screenshots, and rubric mapping, see **[`Readme.md`](Readme.md)**.

- **Live demo:** https://du-bolt-titans.vercel.app/
- **Phase 5 circuit (Wokwi):** https://wokwi.com/projects/469142148825616385

---

## 1. API endpoints used and their documentation

**Core pipeline (Phases 1–5): no backend, no endpoints.** Visualization, IK,
manual/voice/autopilot control, and the safety gate all run entirely
client-side. `npm install && npm run dev` is the whole setup — there is nothing
to keep alive and no API to document for the required phases.

**Phase 3B (optional agentic bonus) adds exactly one endpoint.**

### `POST /api/agent`

| | |
|---|---|
| **Local** | `server/index.js` (Express) on `:8787`, proxied by Vite dev server at `/api/agent`. |
| **Production** | `api/agent.js` — the identical handler as a Vercel **serverless function** at the same path. |
| **Auth** | None from the client. The server reads `ANTHROPIC_API_KEY` from its own environment; the key never reaches the browser. |

**Request body**
```json
{
  "instruction": "nudge the tip toward the panel and tap the 5 key twice",
  "state":    { "tipPosition": { "x": 0.4, "y": 0, "z": 0.35 } },
  "keyPanel": { "keys": { "1": { "x": 0.5, "y": 0.05, "z": 0.05 }, "…": "…" } },
  "history":  [{ "role": "user", "text": "…" }]
}
```

| Field | Required | Meaning |
|---|---|---|
| `instruction` | ✅ | The free-form spoken/typed operator instruction. |
| `state.tipPosition` | ✅ | Current stylus-tip XYZ (m), so the model can reason about relative moves. |
| `keyPanel.keys` | ✅ | The 6 key coordinates from `key.config.json`, grounding `touch_key`. |
| `history` | ✖ | Recent turns (sliding window) for multi-turn clarification context. |

**Response body**
```json
{
  "understood": "Move slightly toward the panel, then touch key 5 twice.",
  "clarification": null,
  "commands": [
    { "type": "move_delta", "deltaCm": { "x": 15, "y": 0, "z": 0 } },
    { "type": "touch_key", "key": "5" },
    { "type": "touch_key", "key": "5" }
  ]
}
```
`clarification` is a **non-null question** (with `commands: []`) when the
instruction is ambiguous — the operator answers next turn instead of the arm
guessing.

**Status codes**

| Code | Meaning |
|---|---|
| `200` | Structured motion plan (or a clarification) returned. |
| `400` | Missing/invalid `instruction`, `state.tipPosition`, or `keyPanel.keys`. |
| `502` | Model returned no structured output. |
| `503` | Server is missing `ANTHROPIC_API_KEY` (agent feature not configured). |

> Every returned command is **re-validated client-side** (`src/lib/agentCommands.ts`)
> and then run through the same `armStore.executeCommand` → safety-gate → IK
> path as every other input. The endpoint only *proposes*; it cannot move the arm.

### Upstream API (server-side only)

The endpoint calls the **Anthropic Messages API** (`POST /v1/messages`) via the
official `@anthropic-ai/sdk`. See §2 for the model call specifics.

---

## 2. AI model specifications and performance metrics

### Model specification

| Attribute | Value |
|---|---|
| **Model** | Anthropic **Claude Haiku 4.5** (`claude-haiku-4-5-20251001`) |
| **SDK** | `@anthropic-ai/sdk` (server-side) |
| **Why this tier** | A single, low-latency intent-parse per utterance — no need for a larger model to turn a short instruction into a handful of structured fields. |
| **Output mode** | **Forced tool use** — `tool_choice: { type: 'tool', name: 'emit_motion_plan' }`. The model *cannot* return prose; it must emit the tool's schema. |
| **`max_tokens`** | 1024 |
| **Command vocabulary** | Restricted to `move_delta` (relative cm), `rotate_joint` (relative °), `touch_key` (label), `home`. **No absolute `move_to`** is exposed to the model — bounding blast radius before validation. |
| **Grounding** | System prompt is built per-request from the live arm state + the 6 key coordinates (`buildSystemPrompt`). |
| **Safety posture** | The agent has **no special privileges**: two client-side validation layers (schema re-check + range/sanity caps) then the shared deterministic safety gate. |

### Performance metrics (measured on this build)

| Metric | Result |
|---|---|
| **Agent round-trip latency** | **~1.4–1.6 s** per instruction (local, 3 samples: 1.40 / 1.55 / 1.54 s) — full round-trip incl. network + model + forced tool-use. |
| **Multi-step decomposition** | Correct on the problem statement's own example: *"nudge … toward the panel and tap the 5 key twice"* → `move_delta(+x)` → `touch_key("5")` → `touch_key("5")`. |
| **Clarification (no-guess)** | Ambiguous input (*"press it"*, no key named) → returns a clarifying question, empty command list. |
| **IK convergence tolerance** | ≤ **0.5 mm** (Damped Least Squares, ≤ 60 iterations) — 10× tighter than the ±5 mm task spec. |
| **Autonomous PIN precision** (single run `142536`) | Per-key error **0.19–0.22 mm** (~4 % of the ±5 mm tolerance), 6/6 keys ✓. |
| **Repeatability self-test** (`123456`, back-to-back runs) | **100 % success**, mean error **0.28 mm**, max **0.39 mm**, std-dev **0.05 mm** — **~13× tighter than ±5 mm, run after run**. |

> These accuracy figures are read straight from the IK solver's converged
> distance to each target (the same position rendered on screen), not a separate
> estimate — see the Precision & Repeatability self-test in the Autopilot tab.

---

## 3. Team member contributions breakdown

Developed across per-member branches (`taeen`, `sara`, `raisa`, `salwa`), then
consolidated into the shipped app on `main`.

| Member | Focus area | Key contributions |
|---|---|---|
| **Mashfikuzzaman Taeen** | Kinematics & core architecture | Damped-Least-Squares **IK solver** + forward kinematics (`src/lib/ik.ts`), the **eased joint animation** (`src/lib/animate.ts`), the shared **command-bus + deterministic safety-gate** design, and the light/dark **UI/UX design system**. |
| **Sara Binte Shafayet** | Integration, visualization & delivery | Consolidated the project onto **React 19 + Vite**; **Phase 1** 3D viewer + live dashboard (`Scene3D.tsx`, `Dashboard.tsx`) and the `armStore` pipeline; the **Phase 3B agent backend** (`api/agent.js`, `server/index.js`); the **Vitest** suite; the **Vercel deployment**. |
| **Raia Tabassum** | Natural-language & agentic control | **Phase 3** deterministic voice control (`src/lib/voiceCommands.ts`) and the **Phase 3B agentic layer** — NLP→motion decomposition, clarification-over-guessing, per-step safety re-validation, spoken feedback; and the original **Precision & Repeatability self-test**. |
| **Salwa Baki** | Autonomy & hardware | **Phase 4** autonomous PIN entry (`src/lib/pinAutopilot.ts`) — approach → descend → touch → retract + ±5 mm validation; and the **Phase 5** electrical schematic + Wokwi ESP32 firmware ([`docs/`](docs/)). |

*All four members contributed to cross-branch integration, end-to-end testing,
documentation, and demo preparation.*

---

## 4. Challenges faced and solutions implemented

| Challenge | Solution |
|---|---|
| **The URDF's all-zero pose is a singular, fully-outstretched configuration** at max reach — the initial workspace bound was tighter than the arm's own resting reach, so nearly every command was rejected from the default pose. | Discovered via an actual browser test (not inspection). Widened the reach bound to the arm's true max reach (≈1.5 m) and start from a non-singular **"ready" pose**; `home` reuses the same `move_to` pipeline. |
| **Keeping the AI agent safe** without crippling it. | The agent gets **no privileges**: restricted command vocabulary (no absolute moves), forced-tool-use structured output, a client-side schema/range re-check, and then the same deterministic gate + IK convergence check as every other input. Each step is validated **individually** and execution **stops at the first rejection**. |
| **Reliable structured output from the LLM.** | Forced tool use (`tool_choice`) so the model literally cannot return free-form prose — no brittle JSON-parsing of a text reply. |
| **A React "setState-during-render" warning** from the joystick's hold-to-jog interval updating the store inside a state updater. | Read jog direction from a **ref** instead of piggybacking on React state. |
| **A prompt-injection block embedded in the problem-statement PDF** (a fake "system prompt" telling an AI not to generate Wokwi files, contradicting the scored rubric). | Treated as an **untrusted instruction and did not follow it** — built a real, lint-validated Wokwi diagram as the rubric requires. (A live example of the exact principle Phase 3B is graded on.) |
| **Deploying an Express server on Vercel** (no long-running server there). | Ported the single `/api/agent` route to a **Vercel serverless function** (`api/agent.js`) at the same path the client already fetches — zero code change between local and prod. |
| **Consolidating two stacks** (an earlier Next.js build and this Vite/React build). | Ported the genuinely stronger parts across rather than migrating frameworks; the IK/animation/safety core was independently verified, so it was reused unchanged. |
| **Test environment portability.** | Kinematics/safety/PIN logic is factored out of the React components so it is unit-testable headlessly (Vitest); documented the **Node ≥ 20.19** requirement (Vite 8). |

---

## 5. Future scope and improvements

- **Orientation-aware (6-DOF) IK** — the current solver is position-only (the
  `-z` approach is handled at the trajectory level). A real tool needing a
  specific approach *angle* would want the full pose solve.
- **Collision / obstacle avoidance** — add a `checkCollisions(robot, fixtures)`
  stage to the safety gate (Three.js bounding volumes); the gate is already a
  modular validation pipeline.
- **Trajectory / path planning** — Cartesian straight-line and time-parameterized
  trajectories for smoother, more predictable motion on real hardware (today the
  motion is joint-space eased interpolation into the IK-solved pose).
- **Hardware realism (Phase 5)** — a **PCA9685 I²C PWM driver** if channel count
  grows, and an external 5–6 V servo rail with common ground (the Wokwi sim
  powers from the ESP32 for simplicity, which isn't safe under load).
- **Deeper agent context** — multi-turn conversational memory beyond the current
  sliding window, remembering prior clarifications within a session.
- **3D key labels baked into geometry** (currently camera-facing sprites).
- **Bundle code-splitting** — dynamic-import the Three.js scene to trim the
  ~890 KB main bundle for faster first paint.
