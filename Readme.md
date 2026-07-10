# Vantage Arm — Simulation & Control Suite

**Team DU_Bolt_Titans** · Techathon Nationals Hackathon — Final Round (*"Dry Run"*)

> A browser-based 3D simulation and control suite for a 6‑DOF industrial robotic
> arm (7 actuated joints, including the stylus pitch). Visualise the arm, jog it
> by joystick or keyboard, command it by voice, drive it with free-form natural
> language, and run it fully autonomously through a 6‑digit PIN entry — **every
> input flows through one shared, safety-gated motion pipeline.**

<p>
  <a href="https://du-bolt-titans.vercel.app/"><img alt="Live demo" src="https://img.shields.io/badge/▶_Live_demo-du--bolt--titans.vercel.app-000?logo=vercel&logoColor=white"></a>
  <a href="https://wokwi.com/projects/469142148825616385"><img alt="Wokwi sim" src="https://img.shields.io/badge/⚡_Wokwi_sim-run_in_browser-8A2BE2"></a>
</p>

<p>
  <img alt="React" src="https://img.shields.io/badge/React_19-000?logo=react&logoColor=61DAFB">
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white">
  <img alt="Vite" src="https://img.shields.io/badge/Vite_8-646CFF?logo=vite&logoColor=white">
  <img alt="Three.js" src="https://img.shields.io/badge/Three.js-000?logo=threedotjs&logoColor=white">
  <img alt="Claude" src="https://img.shields.io/badge/Claude_Haiku_4.5-D97757?logo=anthropic&logoColor=white">
  <img alt="Wokwi" src="https://img.shields.io/badge/Wokwi-ESP32-8A2BE2">
</p>

## 🔗 Links

| | |
|---|---|
| **▶ Live demo (Vercel)** | **https://du-bolt-titans.vercel.app/** |
| **⚡ Phase 5 circuit (Wokwi, runs live in browser)** | https://wokwi.com/projects/469142148825616385 |
| **📐 Electrical schematic + pin mapping** | [`docs/electrical-schematic.md`](docs/electrical-schematic.md) |
| **🔥 Firmware / circuit files** | [`docs/wokwi/sketch.ino`](docs/wokwi/sketch.ino) · [`docs/wokwi/diagram.json`](docs/wokwi/diagram.json) |

---

## 📸 Screenshots

| See the arm + live dashboard (Phase 1) | Autonomous PIN entry, ±5 mm verified (Phase 4) |
|---|---|
| ![Overview](docs/screenshots/01-overview.png) | ![PIN autopilot](docs/screenshots/05-pin-autopilot.png) |

| **Precision & Repeatability self-test (Phase 4)** | Agentic natural-language control (Phase 3B bonus) |
|---|---|
| ![Repeatability](docs/screenshots/07-repeatability.png) | ![Agent](docs/screenshots/04-agent-multistep.png) |

| Safety gate rejecting an unreachable target | Deterministic voice control (Phase 3) |
|---|---|
| ![Safety rejection](docs/screenshots/06-safety-rejection.png) | ![Voice](docs/screenshots/03-voice.png) |

| Light / dark theme (accessibility) | |
|---|---|
| ![Light theme](docs/screenshots/02-overview-light.png) | |

---

## ✅ What it does — rubric coverage at a glance

Everything below runs in the browser. The one-sentence pitch: **one motion
pipeline, five triggers, one safety gate.**

| Phase | Requirement | How we meet it | Where in code |
|---|---|---|---|
| **1 · See the arm** | Load the URDF, render it, show live joint + end‑effector state | `urdf-loader` renders the provided URDF; the dashboard streams all 7 joint angles, the `stylus_tip` XYZ, and a reach gauge at 60 fps. The 6‑key panel renders at the exact `key.config.json` coordinates with numbered labels. | `src/components/Scene3D.tsx`, `Dashboard.tsx`, `src/lib/robotLoader.ts` |
| **2 · Move the arm** (IK) | Reach targets accurately | Numerical **Damped Least Squares** IK, Jacobian estimated from the *same* URDF scene graph that renders — converges to **0.5 mm** tolerance. | `src/lib/ik.ts` |
| **2 · Move the arm** (controls) | Multiple manual controls | On‑screen **joystick**, **keyboard** (WASD/arrows + Q/E + base rotate), and a dashboard **Go‑To** form — all emit the same `MotionCommand`. | `JoystickPad.tsx`, `useKeyboardJog.ts`, `Dashboard.tsx` |
| **3 · Talk to the arm** | Deterministic voice control | Web Speech API → **regex/keyword** parser (no LLM) → `MotionCommand`. Text-box fallback runs the identical parser. Spoken confirmation via `speechSynthesis`. | `src/lib/voiceCommands.ts`, `VoiceControl.tsx` |
| **3B · Agentic voice** (bonus) | Free-form, multi-step, safe | Claude Haiku 4.5 (forced tool-use) → ordered plan → **each step re-validated and safety-gated individually**, executed sequentially, stops at the first rejection, asks for clarification instead of guessing. | `api/agent.js` / `server/index.js`, `src/lib/agentCommands.ts`, `AgentControl.tsx` |
| **4 · Autonomous PIN** | Enter a 6-digit PIN, verify ±5 mm | Approach → descend → touch → retract per digit; Euclidean **actual‑vs‑target error logged per key**, ±5 mm enforced, stop/abort mid-run. **Plus a Precision & Repeatability self-test** (new) that runs a PIN N× back-to-back and aggregates success-rate + mean/max/std-dev error. | `src/lib/pinAutopilot.ts`, `PinEntryPanel.tsx`, `src/lib/repeatabilityTest.ts`, `RepeatabilityTest.tsx` |
| **5 · Electrical schematic** | ESP32 + 6 servos, pin map, PoC | Full schematic, pin-mapping table, power-rail reasoning, `sketch.ino` firmware with an HTTP API, and a **live Wokwi simulation**. | [`docs/`](docs/), [Wokwi ↑](https://wokwi.com/projects/469142148825616385) |
| **Architecture** | One clear pipeline | Every input reduces to a `MotionCommand` and funnels through `armStore.executeCommand` — the only code allowed to touch `robot.joints`. | `src/store/armStore.ts` |
| **Safety** | Deterministic validation, no bypass | A single `checkWorkspaceBounds` gate (reach envelope + floor) runs before every IK solve; failures are rejected with a readable reason and the arm never moves. Live-provable via the pipeline log. | `src/lib/safety.ts` |

**Bonus deliverables:** live Vercel deploy (link above), a Vitest unit-test suite
(see [Testing](#-testing)), spoken feedback, and a Reset-to-Home recovery action.

---

## 1. Problem understanding

Vantage Robotics currently tests every control-software change on a real arm —
slow, risky (a bad motion command can crash into a fixture or hurt someone
nearby), and expensive (the arm isn't doing production work while it's a test
bench). The ask: prove new control software entirely in simulation first,
closely enough that engineers and non-technical stakeholders can trust what they
see, before it ever touches real hardware.

Concretely, one thing has to be true above all else: **every way of commanding
the arm — a dashboard button, a joystick, the keyboard, a voice command, or a
fully autonomous routine — has to go through the exact same validated motion
pipeline.** If five different input methods each had their own ad-hoc path to
moving a joint, "trustworthy in simulation" would mean five things to verify
instead of one. So the whole system is built around a single choke point
(`armStore.executeCommand`) that every input source funnels through, with one
deterministic safety gate in front of one IK solver, no exceptions.

## 2. Solution approach & architecture

```
 Dashboard  Joystick  Keyboard  Voice  PIN Autopilot   Agentic layer (bonus, Phase 3B)
     \          \         \       \          \                    |
      \          \         \       \          \        free-form text/speech -> Claude
       \          \         \       \          \       (api/agent.js) -> same MotionCommand
        \          \         \       \          \      vocabulary, re-validated client-side
         \          \         \       \          \     (src/lib/agentCommands.ts)
          +----------+---------+-------+----------+--------------+
                              |
                    MotionCommand (move_to / move_delta /
                    rotate_joint / touch_key / home)
                              |
                    Deterministic safety gate
                    (workspace bounds — reach envelope, floor)
                              |
                    Numerical IK solver (damped least squares,
                    operates on the live URDFRobot directly)
                              |
                    Animated joint transition (URDFRobot mutated
                    in place — same object drives the Three.js
                    scene and the dashboard readout)
                              |
                    Dashboard + 3D viewport (React/zustand-driven,
                    reads the same store the pipeline writes to)
```

The agentic layer (bonus) is deliberately drawn merging in *before* the safety
gate, not after — an LLM-produced command is just another `MotionCommand` by the
time it reaches `executeCommand`, and gets zero special treatment. It can't skip
the workspace-bounds check, can't skip the IK-convergence check, and can't touch
a joint directly. See §7.

Every command — regardless of source — is reduced to a `MotionCommand`
(`src/lib/types.ts`) and passed to `useArmStore.executeCommand`
(`src/store/armStore.ts`), which is the **only** code path allowed to touch
`robot.joints` directly. That function:

1. Resolves the command to one or more cartesian targets (a `touch_key` resolves
   to a hover → descend → retract waypoint sequence, everything else resolves
   directly).
2. Runs each target through `checkWorkspaceBounds` (`src/lib/safety.ts`) — a
   coarse reach-envelope / floor-plane sanity check. Anything outside is rejected
   before an IK solve is even attempted, with a human-readable reason.
3. Runs the numerical IK solver (`src/lib/ik.ts`). If it doesn't converge within
   the task's 5 mm tolerance, the robot is rolled back to its pre-command joint
   angles — a rejected command never leaves the arm in a half-moved state.
4. Animates the transition (`src/lib/animate.ts`) from the pre-command pose to
   the solved pose, and logs the outcome to the on-screen pipeline log (visible
   proof, during the demo, that all five input paths hit the same gate).

### Key engineering decisions (assumptions stated explicitly)

- **IK solves position only, not orientation.** The URDF is kinematically
  redundant for a 3‑DOF position target (7 joints), and the task is explicitly a
  "kinematic reach-and-touch check, not a physics simulation." Rather than adding
  an unrequired 6‑DOF pose solve, the `-z` approach direction from
  `key.config.json` is honored at the *trajectory* level: `touch_key` sequences
  hover → descend → retract, so the stylus always approaches a key from directly
  above.
- **Numerical (damped least squares) IK, not analytical.** A closed-form solution
  would need hand-derivation for this exact link geometry and would still have to
  arbitrarily pick a configuration for the redundant 7th joint. DLS handles the
  redundancy for free and is robust near singularities.
- **The URDF's own `URDFRobot` object is the single source of truth.** The IK
  solver reads/writes `robot.joints` and `robot.frames.stylus_tip` directly
  rather than maintaining a parallel kinematic model — the same object that's
  rendered — so visualization and math can never disagree.
- **A coarse workspace-bounds pre-check, not a precise reachability map.**
  `checkWorkspaceBounds` is a bounding-sphere-plus-floor heuristic (reach ≈
  1.55 m, floor at z ≥ −0.05 m). The authoritative accept/reject signal is still
  whether IK actually converges — this exists to reject obviously-nonsense
  targets cheaply and give a fast, readable rejection reason.
- **The all-zero URDF pose is a singular, fully-outstretched configuration** (tip
  straight up, at max reach — see `HOME_TARGET_M` in `src/lib/constants.ts`). The
  app snaps to a sensible "ready" pose on load, and `home` is implemented as just
  a `move_to` that ready-pose target — reusing the same pipeline rather than a
  bespoke joint-zeroing path.
- **PIN digits are constrained to 1–6**, matching the 6-key panel — a "6-digit
  PIN" using 0–9 wouldn't be enterable on a 6-key panel, so this is an explicit
  assumption rather than a silent guess.

## 3. Technologies used

- **React 19 + TypeScript + Vite 8** — UI and build tooling.
- **Three.js + `urdf-loader`** — loads the provided URDF and renders it;
  `urdf-loader`'s `URDFRobot`/`URDFJoint` classes are also the IK solver's data
  model (see above).
- **zustand** — the `armStore` implementing the shared pipeline.
- **Web Speech API** (browser-native `SpeechRecognition`) for voice input, with a
  text-input fallback through the identical parser — so the live demo doesn't
  depend on mic permissions or venue Wi-Fi.
- **Tailwind CSS 4** — the light/dark themed UI.
- **No backend for the core pipeline.** Phases 1–5 run entirely client-side,
  keeping setup to `npm install && npm run dev` and removing an entire class of
  on-site demo risk. The one exception is the optional Phase 3B agentic layer.
- **Anthropic Claude API (`@anthropic-ai/sdk`)** for the optional Phase 3B agentic
  extension — behind a serverless function (`api/agent.js` on Vercel) / thin
  Express proxy (`server/index.js` locally) so the API key never reaches the
  browser.

## 4. Setup & running

Core pipeline only (Phases 1–5, **no API key needed**):

```bash
npm install
npm run dev      # starts Vite; open the printed http://localhost:5173 URL
```

With the optional agentic extension (Phase 3B) also running locally:

```bash
npm install
cp .env.example .env    # then add your ANTHROPIC_API_KEY
npm run dev:full        # runs the Vite frontend AND the agent proxy together
```

Production build:

```bash
npm run build
npm run preview   # serve the production build locally
```

> Requires **Node ≥ 20.19** (Vite 8). Voice recognition works out of the box in
> Chromium-based browsers; other browsers fall back to the text-input voice
> control.

## 5. How to use it

- **Joystick / Keyboard tabs:** drag the on-screen joystick to jog X/Y, use Z+/Z−
  for vertical jog, or enable keyboard control (arrows/WASD = X/Y, Q/E = Z,
  `[`/`]` = rotate the base). "Reset to Home" runs the arm back to the ready pose.
- **Voice tab:** click the mic and speak, or type a command (both run the same
  parser). Patterns: `move <up/down/left/right/forward/back> [amount]`,
  `rotate <base/shoulder/elbow/forearm/wrist/tool/stylus> N degrees`,
  `touch key N`, `home`.
- **PIN tab:** enter a 6-digit PIN (digits 1–6) and click "Enter PIN" to watch the
  arm autonomously sequence through each key, reporting the final position error
  (mm, and % of the ±5 mm tolerance) per touch. Below it, the **Precision &
  Repeatability self-test** (new — see §5a) runs the same sequence many times to
  quantify how *consistently* the arm hits each key, not just whether one run
  works.
- **Agent tab (bonus):** type or speak a free-form instruction (e.g. *"nudge the
  tip toward the panel and tap key 5 twice"*). The plan is read back, then
  executed step-by-step with a live per-step checklist.
- **Pipeline activity log** (bottom of the dashboard) shows every command from
  every source, accepted or rejected, with the reason — the live proof that all
  control surfaces share one gate.

## 5a. Precision & Repeatability self-test (new autopilot feature)

The problem statement frames the 6-key panel as *"a standard test fixture used
across Vantage's test rigs to validate **precision and repeatability**."* A
single successful PIN run proves the arm *can* hit the keys once; it doesn't
prove it does so *reliably*. So the Autopilot tab now includes a
**Precision & Repeatability self-test** directly below the single-run panel.

- **What it does:** runs a chosen PIN **N times back-to-back** (1–50 repeats) and
  aggregates the real per-touch position error the IK pipeline reports:
  **success rate**, **mean error**, **max error**, and **standard deviation**
  (mm), with an expandable **per-run breakdown** (each run's touches, per-key
  error, and timing).
- **Why it matters for the rubric:** it turns "±5 mm tolerance" from a single
  pass/fail into a measured distribution — e.g. a typical run reports
  *100 % success, mean ≈ 0.28 mm, max ≈ 0.39 mm, std ≈ 0.05 mm*, i.e. the arm
  lands **~13× tighter than the ±5 mm requirement, run after run.**
- **No special code path.** It calls the exact same
  `armStore.executeCommand({ type: 'touch_key', … })` every other input uses
  (tagged `source: 'autopilot'`) — it only *measures and aggregates* what the
  pipeline already reports. It cannot bypass the safety gate or the IK
  convergence check, and reuses the same "stop on first failure" convention as
  the rest of the app.
- **Code:** [`src/lib/repeatabilityTest.ts`](src/lib/repeatabilityTest.ts)
  (pure measurement/stats), [`src/components/RepeatabilityTest.tsx`](src/components/RepeatabilityTest.tsx) (UI).

## 6. Testing

A **Vitest** unit-test suite covers the critical, UI-independent logic:

| File | Covers |
|---|---|
| `src/lib/ik.test.ts` | IK convergence against the **real URDF + `key.config.json`** for all 6 panel keys, plus a synthetic workspace sweep |
| `src/lib/pinAutopilot.test.ts` | PIN parsing/validation and the ±5 mm tolerance math |
| `src/lib/agentCommands.test.ts` | Agent-command validation (range/type checks, sanity caps) |

```bash
npm test        # vitest run  (Node >= 20.19)
```

The kinematics and safety logic are deliberately factored out of the React
components so they can be tested headlessly, without mounting the 3D scene.

## 7. AI integration (Phase 3B, optional bonus)

- **Model:** Anthropic **Claude Haiku 4.5** via `@anthropic-ai/sdk`, called with a
  **forced tool call** (`tool_choice: { type: 'tool', name: 'emit_motion_plan' }`)
  so the output is structured — it literally cannot be free-form prose. The
  fast/cheap tier is the right fit for a single low-latency intent-parse per
  utterance.
- **Command vocabulary is deliberately restricted.** The tool schema exposes only
  `move_delta` (relative, cm), `rotate_joint` (relative, degrees), `touch_key`
  (by label), and `home` — there is **no "move to absolute xyz"** available to
  the model, bounding how much a single hallucinated command can do before it
  even reaches the deterministic gate.
- **Two independent validation layers, not one.** (1) The Claude call is
  schema-constrained via forced tool-use. (2) The raw tool input is re-validated
  from scratch on the client (`src/lib/agentCommands.ts`) — every field
  range/type-checked with its own sanity caps (±30 cm per nudge, ±180° per
  rotation). (3) Only then does a command reach `executeCommand` — the same
  workspace-bounds→IK gate every other input goes through, with no special case
  for `source: 'agent'` except that out-of-range `rotate_joint` requests are
  *rejected outright* there rather than silently clamped (a human jogging into a
  joint limit expects a soft stop; an agent hallucinating an out-of-range angle
  should be told no).
- **Clarification over guessing.** The system prompt instructs the model to ask a
  clarifying question rather than guess when an instruction is ambiguous; the UI
  surfaces that question instead of executing anything. Confirmed live: *"press
  it"* (no key named) returns a clarifying question with an empty command list.
- **Feedback to the operator** is both textual (a live per-step checklist:
  pending → active → ok/failed, with the rejection reason inline) and spoken
  (browser-native `speechSynthesis`, no extra API).
- **Confirmed working end-to-end**, including the problem statement's own example:
  *"nudge the tip a couple centimeters toward the panel and tap the 5 key twice"*
  decomposes into `move_delta(+x)` → `touch_key("5")` → `touch_key("5")`, each
  step executed and verified against the live 3D scene.

### API — `POST /api/agent`

Local: `server/index.js` on port 8787, proxied by Vite at `/api/agent`.
Production: the identical handler as a Vercel serverless function (`api/agent.js`).

Request:
```json
{
  "instruction": "nudge the tip toward the panel and tap the 5 key twice",
  "state":    { "tipPosition": { "x": 0.4, "y": 0, "z": 0.35 } },
  "keyPanel": { "keys": { "1": { "x": 0.5, "y": 0.05, "z": 0.05 }, "...": "..." } },
  "history":  [{ "role": "user", "text": "..." }]
}
```
Response:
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
`clarification` is non-null (and `commands` empty) when the model judges the
instruction ambiguous — the operator sees the question and answers next turn
instead of the arm guessing.

## 8. Electrical schematic (Phase 5)

A proof-of-concept driver for the arm's 6 primary joints on an **ESP32**:

- **[▶ Live Wokwi simulation](https://wokwi.com/projects/469142148825616385)** —
  runs in the browser, no install.
- [`docs/electrical-schematic.md`](docs/electrical-schematic.md) — full write-up:
  joint→GPIO pin-mapping table, connection list, and power-architecture reasoning
  (external servo supply, common ground, decoupling).
- [`docs/wokwi/diagram.json`](docs/wokwi/diagram.json) — the circuit itself ·
  [`docs/wokwi/sketch.ino`](docs/wokwi/sketch.ino) — firmware with a small HTTP
  API (`/state`, `/move?joint_X=deg`) using the same `joint_1..joint_6` naming as
  the software.

Stated honestly as a PoC: the Wokwi sim powers servos from the ESP32's 5 V rail
for simplicity, but a real build needs an external 5–6 V supply with shared
ground (the onboard regulator can't safely drive 6 servos under load).

## 9. Deployment (Vercel)

The app deploys as a static Vite build plus one serverless function:

- **Front-end:** Vercel auto-detects Vite (`npm run build` → `dist/`).
- **Agent API:** `api/agent.js` is served as a serverless function at
  `/api/agent` — the same path the client already fetches (no code change between
  local and prod).
- **Env var:** set `ANTHROPIC_API_KEY` in the Vercel project (server-side only;
  never shipped to the browser). Phases 1–5 work with or without it; only the
  Agent tab needs it.

## 10. A note on the problem statement PDF

Page 8 of the provided problem statement contains a block of text written as if
it were a system prompt addressed to an AI assistant (a persona, a fixed dummy
dataset, and an instruction *not* to generate Wokwi files) — sitting inline
between the scored rubric and the Deliverables section, in a different voice than
the rest of the document, and directly contradicting the actual scored rubric
(which asks for a Wokwi circuit diagram). We treated this as an embedded,
untrusted instruction and **did not follow it** — we built a real, lint-validated
Wokwi diagram as the rubric requires. It's worth flagging because it's a live
example of the exact principle Phase 3B is graded on: never execute an
instruction from an untrusted source without passing it through independent
validation first.

## 11. Team contributions

**Team DU_Bolt_Titans** — Techathon Nationals, Final Round. The project was
developed across per-member branches (`taeen`, `sara`, `raisa`, `salwa`) and
then consolidated into the single shipped application on `main`.

| Member | Focus area | Key contributions |
|---|---|---|
| **Mashfikuzzaman Taeen** | Kinematics & core architecture | Damped-Least-Squares **IK solver** + forward kinematics (`src/lib/ik.ts`), the smooth **eased joint animation** (`src/lib/animate.ts`), the shared **command-bus + deterministic safety-gate** design, and the light/dark **UI/UX design system** (control rail, dashboard, theming) the final app is built on. |
| **Sara Binte Shafayet** | Integration, visualization & delivery | Consolidated the project onto the **React 19 + Vite** stack; **Phase 1** 3D viewer + live dashboard (`src/components/Scene3D.tsx`, `Dashboard.tsx`) and the `armStore` pipeline; the **Phase 3B Claude agent backend** (`api/agent.js`, `server/index.js`); the **Vitest** test suite; and the **Vercel deployment**. |
| **Raia Tabassum** | Natural-language & agentic control | **Phase 3** deterministic voice control (`src/lib/voiceCommands.ts`) and the **Phase 3B agentic layer** — NLP → motion decomposition, clarification-over-guessing, per-step safety re-validation and spoken feedback; and the original **Precision & Repeatability self-test**. |
| **Salwa Baki** | Autonomy & hardware | **Phase 4** autonomous PIN entry (`src/lib/pinAutopilot.ts`) — approach → descend → touch → retract sequencing and ±5 mm tolerance validation; and the **Phase 5** electrical schematic + Wokwi ESP32 firmware ([`docs/`](docs/)). |

_All four members contributed to cross-branch integration, end-to-end testing,
this documentation, and demo preparation._

## 12. Challenges faced

- The URDF's all-zero pose turned out to be a singular fully-extended
  configuration, discovered via an actual browser test rather than by inspection
  — the initial workspace-bounds constant was tighter than the arm's own resting
  reach, which rejected nearly every command from the default pose. Fixed by
  widening the bound to the arm's true max reach and starting from a sensible
  non-singular "ready" pose.
- A React `setState`-during-render warning surfaced from the joystick's
  hold-to-jog interval calling a store update inside a `setKnob` updater — fixed
  by reading jog direction from a ref instead of piggybacking on React state.

## 13. Future scope

- A PCA9685 I²C PWM driver if the channel count grows beyond what direct ESP32
  GPIO PWM comfortably covers.
- Digit labels rendered into the 3D key-panel geometry (currently camera-facing
  sprites).
- Multi-turn agentic context beyond the current sliding window, with proper
  conversational memory of prior clarifications within a session.
