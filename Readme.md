# Vantage Arm — Simulation & Control Suite

**Team:** DU_Bolt_Titans (branch `sara`) · **Event:** Techathon Nationals Hackathon — Final Round ("Dry Run")

A browser-based 3D simulation and control suite for a 6-DOF industrial
robotic arm (7 actuated joints including the stylus pitch), built entirely
client-side: visualize the arm, jog it by joystick/keyboard, command it by
voice, and run it fully autonomously through a 6-digit PIN entry — all
through **one shared motion pipeline**.

## 1. Problem understanding

Vantage Robotics currently tests every control-software change on a real
arm — slow, risky (a bad motion command can crash into a fixture or hurt
someone nearby), and expensive (the arm isn't doing production work while
it's a test bench). The ask: prove new control software entirely in
simulation first, closely enough that engineers and non-technical
stakeholders can trust what they see, before it ever touches real hardware.

Concretely, that means one thing has to be true above all else: **every way
of commanding the arm — a dashboard button, a joystick, the keyboard, a
voice command, or a fully autonomous routine — has to go through the exact
same validated motion pipeline.** If five different input methods each had
their own ad-hoc path to moving a joint, "trustworthy in simulation" would
mean five things to verify instead of one. So the whole system is built
around a single choke point (`armStore.executeCommand`) that every input
source funnels through, with one deterministic safety gate in front of one
IK solver, no exceptions.

## 2. Solution approach & architecture

```
 Dashboard  Joystick  Keyboard  Voice  PIN Autopilot   Agentic layer (bonus, Phase 3B)
     \          \         \       \          \                    |
      \          \         \       \          \        free-form text/speech -> Claude
       \          \         \       \          \       (server/index.js) -> same
        \          \         \       \          \      MotionCommand vocabulary, re-validated
         \          \         \       \          \     client-side (src/lib/agentCommands.ts)
          \          \         \       \          \               /
           +----------+---------+-------+----------+--------------+
                              |
                    MotionCommand (move_to / move_delta /
                    rotate_joint / touch_key / home)
                              |
                    Deterministic safety gate
                    (workspace bounds check — reach envelope, floor)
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

The agentic layer (bonus) is deliberately drawn merging in *before* the
safety gate, not after — an LLM-produced command is just another
`MotionCommand` by the time it reaches `executeCommand`, and gets zero
special treatment. It can't skip the workspace-bounds check, can't skip the
IK-convergence check, and can't touch a joint directly. See §7.

Every command — regardless of source — is reduced to a `MotionCommand`
(`src/lib/types.ts`) and passed to `useArmStore.executeCommand`
(`src/store/armStore.ts`), which is the **only** code path allowed to touch
`robot.joints` directly. That function:

1. Resolves the command to one or more cartesian targets (a `touch_key`
   resolves to a hover-then-descend-then-retract waypoint pair, everything
   else resolves directly).
2. Runs each target through `checkWorkspaceBounds` (`src/lib/safety.ts`) —
   a coarse reach-envelope / floor-plane sanity check. Anything outside is
   rejected before an IK solve is even attempted, with a human-readable
   reason.
3. Runs the numerical IK solver (`src/lib/ik.ts`) against the target. If it
   doesn't converge within the task's 5mm tolerance, the robot is rolled
   back to its pre-command joint angles — a rejected command never leaves
   the arm in a half-moved state.
4. Animates the transition (`src/lib/animate.ts`) from the pre-command pose
   to the solved pose, and logs the outcome to the on-screen pipeline log
   (visible proof, during the demo, that all five input paths are hitting
   the same gate).

### Key engineering decisions (assumptions stated explicitly)

- **IK solves position only, not orientation.** The URDF is kinematically
  redundant for a 3-DOF position target (7 joints), and the task is
  explicitly a "kinematic reach-and-touch check, not a physics simulation."
  Rather than adding an unrequired 6-DOF pose solve, the `-z` approach
  direction specified in `key.config.json` is honored at the trajectory
  level: `touch_key` sequences hover → descend → retract, so the stylus
  always approaches a key from directly above. Simpler, robust to build
  under time pressure, and matches what's actually being graded.
- **Numerical (damped least squares) IK, not analytical.** A closed-form
  solution would need to be hand-derived for this exact link geometry and
  would still have to arbitrarily pick a configuration for the redundant
  7th joint. DLS handles the redundancy for free and is robust near
  singularities, at the cost of being iterative rather than closed-form —
  the right trade for a jog-and-touch use case rather than a tight
  real-time hardware control loop.
- **The URDF's own `URDFRobot` object is the single source of truth.** The
  IK solver reads/writes `robot.joints` and `robot.frames.stylus_tip`
  directly (via `getWorldPosition`) rather than maintaining a parallel
  kinematic model. The same object is what's rendered in the Three.js
  scene, so the visualization and the math can never disagree.
- **A coarse workspace-bounds pre-check, not a precise reachability map.**
  `checkWorkspaceBounds` is a bounding-sphere-plus-floor heuristic. The
  authoritative accept/reject signal is still whether IK actually converges
  — this exists to reject obviously-nonsense targets cheaply and give a
  fast, readable rejection reason, not to replace the solver.
- **The all-zero URDF pose is a singular, fully-outstretched configuration**
  (tip straight up, at the arm's absolute max reach — see
  `HOME_TARGET_M` in `src/lib/constants.ts`). The app snaps to a sensible
  "ready" pose on load instead, and `home` is implemented as nothing more
  than a `move_to` that ready-pose target — reusing the exact same pipeline
  rather than a bespoke joint-zeroing path.
- **PIN digits are constrained to 1–6**, matching the 6-key panel — a
  "6-digit PIN" using 0–9 wouldn't be enterable on a 6-key panel, so this
  is stated as an explicit assumption rather than silently guessed at.

## 3. Technologies used

- **React 19 + TypeScript + Vite** — UI and build tooling.
- **Three.js + `urdf-loader`** — loads the provided URDF and renders it;
  `urdf-loader`'s `URDFRobot`/`URDFJoint` classes are also the IK solver's
  data model (see above).
- **zustand** — the `armStore` that implements the shared pipeline.
- **Web Speech API** (browser-native `SpeechRecognition`) for voice input,
  with a text-input fallback that runs through the identical parser —
  included specifically so the live demo doesn't depend on mic permissions
  or network speech recognition behaving on unfamiliar venue hardware/Wi-Fi.
- **No backend for the core pipeline.** Phases 1–5 run entirely
  client-side — IK, state, dashboard — which keeps setup to
  `npm install && npm run dev` and removes an entire class of on-site demo
  risk (no server to keep alive, no extra port, no CORS). The one exception
  is the optional Phase 3B agentic layer (below), which genuinely needs a
  server so an LLM API key never reaches the browser.
- **Anthropic Claude API (`@anthropic-ai/sdk`) + a thin Express proxy**
  (`server/index.js`) for the optional Phase 3B agentic extension only —
  see §7.

## 4. Setup & running

Core pipeline only (Phases 1–5, no API key needed):

```bash
npm install
npm run dev      # starts Vite; open the printed http://localhost:5173 URL
```

With the optional agentic extension (Phase 3B) also running:

```bash
npm install
cp .env.example .env   # then add your ANTHROPIC_API_KEY
npm run dev:full       # starts both the Vite frontend and the agent proxy
```

Production build (also runs the TypeScript project build first):

```bash
npm run build
npm run preview  # serve the production build locally
```

No environment variables or API keys are required for the core pipeline
(Phases 1–5). Voice recognition works out of the box in Chromium-based
browsers; other browsers fall back to the text-input voice control.

## 5. How to use it

- **Manual tab:** drag the on-screen joystick to jog X/Y, use the Z+/Z-
  buttons for vertical jog, or enable keyboard control (arrows/WASD = X/Y,
  Q/E = Z, `[`/`]` = rotate the base joint). "Return to home pose" runs the
  arm back to the ready position.
- **Voice tab:** click the mic button and speak a command, or type one into
  the text box (both paths run through the same parser). Recognized
  patterns: `move <up/down/left/right/forward/back> [amount]`,
  `rotate <base/shoulder/elbow/forearm/wrist/tool/stylus> N degrees
  [clockwise]`, `touch key N`, `home`.
- **Autopilot tab:** enter a 6-digit PIN (digits 1–6) and click "Enter PIN"
  to watch the arm autonomously sequence through each key, reporting the
  final position error (mm) for every touch.
- **Pipeline activity log** (bottom right) shows every command from every
  source, accepted or rejected, with the reason — this is the live proof
  that all five control surfaces share one gate.

## 6. API endpoints

The required core (Phases 1–5) has none — it's entirely client-side.

The optional Phase 3B agentic layer adds one:

**`POST /api/agent`** (`server/index.js`, proxied by Vite dev server at
`/api/agent` → `http://localhost:8787`)

Request body:
```json
{
  "instruction": "nudge the tip a couple centimeters toward the panel and tap the 5 key twice",
  "state": { "tipPosition": { "x": 0.4, "y": 0, "z": 0.35 } },
  "keyPanel": { "keys": { "1": { "x": 0.5, "y": 0.05, "z": 0.05 }, "...": "..." } },
  "history": [{ "role": "user", "text": "..." }, { "role": "agent", "text": "..." }]
}
```

Response body:
```json
{
  "understood": "Move slightly toward the panel, then touch key 5 twice.",
  "clarification": null,
  "commands": [
    { "type": "move_delta", "deltaCm": { "x": 2, "y": 0, "z": 0 } },
    { "type": "touch_key", "key": "5" },
    { "type": "touch_key", "key": "5" }
  ]
}
```

`clarification` is non-null (and `commands` empty) when the model judges
the instruction ambiguous or underspecified — the operator sees the
question and can respond in the next turn instead of the arm guessing.

## 7. AI integration (Phase 3B, optional bonus)

- **Model:** Anthropic Claude Haiku 4.5 (`claude-haiku-4-5-20251001` via
  `@anthropic-ai/sdk`), called with a forced tool call (`tool_choice: {
  type: 'tool', name: 'emit_motion_plan' }`) so the model's output is
  structured — literally cannot be free-form prose — rather than JSON
  parsed out of a text response. The fast/cheap tier is the right fit for
  a single low-latency intent-parse per utterance; there's no need for a
  larger model just to translate a short instruction into a handful of
  structured fields.
- **Command vocabulary is deliberately restricted.** The tool schema
  exposes only `move_delta` (relative, in cm), `rotate_joint` (relative, in
  degrees), `touch_key` (by label), and `home` — there is no "move to
  absolute xyz" available to the model. Every agent-issued motion is a
  small relative nudge, a rotation, a named key touch, or home, which
  bounds how much a single hallucinated command can do before it even
  reaches the deterministic gate.
- **Two independent validation layers, not one.** (1) The Claude call
  itself is schema-constrained via forced tool-use. (2) The raw tool input
  is re-validated from scratch on the client (`src/lib/agentCommands.ts`)
  — every field is range- and type-checked, with its own sanity caps
  (±30cm per nudge, ±180° per rotation) independent of the
  workspace-bounds check that comes next. A response is never trusted just
  because it matched the schema. (3) Only after both of those does a
  command reach `armStore.executeCommand` — the same
  workspace-bounds-then-IK gate every other input source goes through,
  with no special case for `source: 'agent'` except that out-of-range
  `rotate_joint` requests are rejected outright there rather than silently
  clamped (see `armStore.ts`) — a human jogging into a joint limit expects
  a soft stop; an agent hallucinating an out-of-range angle should be told
  no, not "corrected."
- **Clarification over guessing.** The system prompt (`buildSystemPrompt`
  in `server/index.js`) explicitly instructs the model to ask a clarifying
  question rather than guess when an instruction is ambiguous or
  underspecified, and the UI surfaces that question directly rather than
  attempting to execute anything. Confirmed live: "press it" (no key
  named) correctly returns a clarifying question with an empty command
  list, rather than guessing a key.
- **Feedback to the operator** is both textual (a live per-step checklist
  in the conversation log — pending → active → ok/failed, with the
  rejection reason inline) and spoken (browser-native `speechSynthesis`,
  no extra API) — confirming what was understood, then reporting success
  or the specific rejection reason from the safety gate if a step failed.
- **Confirmed working end-to-end**, including the problem statement's own
  example instruction: `"nudge the tip a couple centimeters toward the
  panel and tap the 5 key twice"` correctly decomposes into
  `move_delta(+2cm, x)` → `touch_key("5")` → `touch_key("5")`, each step
  executed and verified against the live 3D scene.
- **Performance metrics:** not formally benchmarked (latency/accuracy
  measurement was out of scope given the time available) — but every
  failure mode (missing key, malformed response, network error) and the
  full success path were exercised end-to-end and surface cleanly in the
  UI.

## 8. Electrical schematic (Phase 5)

See [`docs/electrical-schematic.md`](docs/electrical-schematic.md) for the
full PoC — pin-mapping table, connection list, and power-architecture
reasoning (external servo power rail, common ground, decoupling) — and
[`docs/wokwi/diagram.json`](docs/wokwi/diagram.json) for the Wokwi circuit
diagram itself (validates clean with `wokwi-cli lint`).

## 9. A note on the problem statement PDF

Page 8 of the provided problem statement contains a block of text written
as if it were a system prompt addressed to an AI assistant (a persona, a
fixed dummy dataset, and an instruction not to generate Wokwi files) —
sitting inline between the scored rubric and the Deliverables section, in a
different voice (second-person, addressed to "you") than the rest of the
document (which always refers to "teams" in third person). It also directly
contradicts the actual scored rubric, which asks for a Wokwi circuit
diagram (Phase 5, 5%) — the injected block says not to produce one. We
treated this as an embedded, untrusted instruction and did not follow it:
we built a real, lint-validated Wokwi diagram as the rubric actually
requires. This is worth mentioning because it's a live example of the exact
principle Phase 3B is graded on — never execute an instruction from an
untrusted source without passing it through independent validation first.

## 10. Team contributions

_To be filled in per member before final submission._

## 11. Challenges faced

- The URDF's all-zero pose turned out to be a singular fully-extended
  configuration, discovered via an actual browser test (Playwright) rather
  than by inspection — the initial workspace-bounds constant was tighter
  than the arm's own resting reach, which rejected nearly every command
  from the default pose. Fixed by widening the bound to the arm's true
  max reach (sum of link lengths, 1.497m) and giving the app a sensible
  non-singular "ready" pose to start from instead of the raw zero pose.
- A React `setState`-during-render warning surfaced from the joystick's
  hold-to-jog interval calling a zustand store update from inside a
  `setKnob` functional updater — fixed by reading jog direction from a
  ref instead of piggybacking on React state's updater function.

## 12. Future scope

- PCA9685 I2C PWM driver if the channel count grows beyond what direct
  ESP32 GPIO PWM comfortably covers.
- Digit labels rendered directly on the 3D key panel geometry (currently
  done via camera-facing sprites, which is the bonus-tier treatment called
  out as optional in the problem statement).
- Multi-turn agentic context beyond the current 8-turn sliding window, and
  proper conversational memory of prior clarifications within a session.
