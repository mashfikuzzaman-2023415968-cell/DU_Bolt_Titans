# Dry Run — Technical Stack & Architecture
### Team reference — read this before writing code. Branch: `taeen`.

This document is the single source of truth for **what we build with** and
**how the pieces fit together**. If you're adding a feature and you're not
sure where it goes, it goes through the Command Bus (Section 3) — not around
it.

---

## 1. Tech Stack (chosen, with reasoning)

| Layer | Choice | Why (not the alternatives) |
|---|---|---|
| Framework | **Next.js 14 (App Router) + TypeScript** | One deployable app gives us both the frontend *and* serverless API routes (needed to keep the Gemini key off the client for Phase 3B) without standing up a separate backend service. Plain Vite+React would need a second server for the agent proxy — not worth the extra moving part in a 12-hour build. |
| 3D rendering | **Three.js + `urdf-loader`** | `urdf-loader` parses URDF directly into a `THREE.Group`/`URDFRobot` matching the joint tree, and exposes `.setJointValue(name, angle)` — exactly the API surface we need for Phase 1/2. Hand-rolling a URDF parser would burn hours we don't have. |
| State management | **Zustand** | One small store (`robotStore`) holds joint angles, EE pose, and the action log. Zustand needs no boilerplate (no reducers/actions ceremony like Redux) and plays cleanly with React re-renders on every animation frame — important since the dashboard updates live. |
| Styling / UI | **Tailwind CSS** | Fast to build a clean dashboard/joystick UI without hand-writing CSS files; matches "Overall Polish" grading criteria with minimal time cost. |
| Command validation | **Zod** | Every structured motion command is parsed through a Zod schema before it reaches the safety gate — malformed commands (including agent output) fail validation immediately, which is exactly what the rubric wants to see enforced. |
| Deterministic voice (Phase 3) | **Web Speech API** (`SpeechRecognition` + `SpeechSynthesis`) | Native in Chrome, zero cost, zero extra dependency, no API key — ideal for the *required* baseline. Reserve paid/hosted STT for the optional bonus only if the browser API proves unreliable in the demo room. |
| Agentic reasoning (Phase 3B, bonus) | **Google Gemini API**, called from a Next.js API route | Matches our existing key-management workflow (`GEMINI_API_KEY` swapped in `.env` shortly before submission — see team notes). Gemini has a generous free tier and good function-calling/structured-output support for converting NL → our command schema. Client never sees the key — it only talks to our own `/api/agent` route. |
| Testing | **Vitest** | Fast, zero-config with Vite/Next, used for the IK/safety-gate math (the part most worth unit-testing under time pressure — UI can be eyeballed, kinematics correctness can't). |
| Deployment | **Vercel** | Native Next.js support, free tier, one-command deploy, satisfies the "deployed URL (bonus)" deliverable with near-zero setup cost. Allowed explicitly by the rulebook. |
| Electrical schematic tool | **draw.io / Excalidraw (diagram only, no exported project file)** | Rulebook explicitly asks for a diagram + labeling, not a Wokwi project export. |

**Deliberately not using:** a separate Express/Node backend (unnecessary
second deployable given Next.js API routes cover the one server-side need
we have — proxying the LLM key), Redux (too much ceremony for one store),
a physics engine (Phase 4 is an explicit kinematic-only check, not physics).

---

## 2. Repository Structure

```
DU_Bolt_Titans/
├── app/                          # Next.js App Router
│   ├── layout.tsx
│   ├── page.tsx                  # main dashboard/scene page
│   └── api/
│       └── agent/route.ts        # POST: NL instruction -> Gemini -> structured command (Phase 3B)
│
├── components/
│   ├── Scene3D.tsx                # Three.js canvas: robot + key panel render
│   ├── Dashboard.tsx              # live joint angles + EE pose readout
│   ├── JoystickControl.tsx        # on-screen jog control
│   ├── KeyboardControl.tsx        # WASD/arrow key handler
│   ├── VoiceControl.tsx           # Phase 3 deterministic voice
│   ├── PinAutopilot.tsx           # Phase 4 UI: PIN input + run/step log
│   └── AgentPanel.tsx             # Phase 3B bonus UI: NL input + response log
│
├── lib/
│   ├── urdf/
│   │   └── loadRobot.ts           # wraps urdf-loader, returns URDFRobot + joint metadata
│   ├── kinematics/
│   │   ├── forwardKinematics.ts   # joint angles -> stylus_tip pose
│   │   ├── inverseKinematics.ts   # target (x,y,z) -> joint angles (DLS solver)
│   │   ├── jointLimits.ts         # per-joint bounds, sourced from the URDF (Section 4.1 of problem doc)
│   │   └── reach.ts               # reach-envelope constant + distance check
│   ├── commands/
│   │   ├── schema.ts              # Zod schema for MotionCommand
│   │   ├── safetyGate.ts          # THE single validation choke point (Section 3)
│   │   └── commandBus.ts          # dispatch(cmd, source) -> safetyGate -> IK -> store
│   ├── voice/
│   │   ├── recognition.ts         # SpeechRecognition wrapper
│   │   ├── synthesis.ts           # SpeechSynthesis wrapper
│   │   └── keywordMap.ts          # phrase -> MotionCommand (deterministic)
│   ├── agent/
│   │   ├── geminiClient.ts        # server-side only; called from app/api/agent/route.ts
│   │   └── promptTemplates.ts
│   └── state/
│       └── robotStore.ts          # Zustand: joint angles[7], EE pose, action log, selected mode
│
├── public/
│   ├── 6_dof_arm.urdf
│   └── key.config.json
│
├── hardware/
│   └── schematic.md               # Phase 5: pin-mapping table + diagram (image/draw.io link)
│
├── tests/
│   └── kinematics.test.ts         # Vitest: FK/IK round-trip, joint-limit clamping, reach checks
│
├── .env.example                   # GEMINI_API_KEY=
├── ARCHITECTURE.md                # this file
├── README.md                      # rulebook-required: problem understanding, setup, run instructions
├── package.json
└── tsconfig.json
```

---

## 3. Core Architecture: the Command Bus

Every one of the five (six, counting the bonus) input methods must produce
the **same structured command** and pass through the **same safety gate**.
This is not a suggestion — it is the #1 thing the rubric grades under
"Overall System Architecture" and "Architecture & Safety."

```ts
// lib/commands/schema.ts
type MotionCommand =
  | { type: "moveTo"; target: { x: number; y: number; z: number }; source: CommandSource }
  | { type: "jog"; delta: { x?: number; y?: number; z?: number }; source: CommandSource }
  | { type: "rotateJoint"; joint: JointName; deltaDeg: number; source: CommandSource }
  | { type: "touchKey"; key: "1"|"2"|"3"|"4"|"5"|"6"; source: CommandSource };

type CommandSource = "dashboard" | "joystick" | "keyboard" | "voice" | "autopilot" | "agent";
```

```
dashboard / joystick / keyboard / voice / autopilot / agent (Phase 3B)
                              │
                    lib/commands/commandBus.ts
                    dispatch(cmd: MotionCommand)
                              │
                 1. Zod schema validation (schema.ts)
                    — malformed shape? reject immediately, log reason
                              │
                 2. safetyGate.ts
                    - reachability: distance(target, base_origin) ≤ REACH_MAX (~1.4m)
                    - per-joint limits: clamp/reject against URDF-sourced bounds
                    - workspace bounds: z must stay above table plane (~0.05m) unless mid-touch
                    — fails any check? reject, return reason string (used for agent's
                      spoken "couldn't be done" response in Phase 3B)
                              │
                 3. inverseKinematics.ts
                    target (x,y,z) -> joint angle vector θ[1..6]
                    (stylus_pitch held perpendicular to panel during touches)
                              │
                 4. robotStore.ts (Zustand)
                    - updates jointAngles, EE pose, appends to action log
                              │
                 5. Subscribers re-render:
                    - Scene3D (urdf-loader .setJointValue per joint)
                    - Dashboard (live readout)
```

**Rule for every teammate:** no component calls `inverseKinematics` or
touches `robotStore` directly for motion. Everything goes through
`commandBus.dispatch(...)`. This is what makes "one pipeline, five triggers"
true in the code, not just in the pitch to judges.

---

## 4. Per-Phase Ownership (suggested split, adjust as needed)

| Phase | Primary files | Depends on |
|---|---|---|
| 1 — See the Arm | `lib/urdf/loadRobot.ts`, `components/Scene3D.tsx`, `components/Dashboard.tsx` | none — build first |
| 2 — Move the Arm | `lib/kinematics/*`, `components/JoystickControl.tsx`, `components/KeyboardControl.tsx`, `lib/commands/*` | Phase 1 |
| 3 — Talk to the Arm | `lib/voice/*`, `components/VoiceControl.tsx` | Phase 2 (commandBus) |
| 4 — Autonomous PIN Entry | `components/PinAutopilot.tsx`, `lib/kinematics/reach.ts` | Phase 2 (commandBus) |
| 5 — Electrical Schematic | `hardware/schematic.md` | independent, can be done in parallel by anyone |
| 3B — Agentic (bonus) | `app/api/agent/route.ts`, `lib/agent/*`, `components/AgentPanel.tsx` | Phase 3 + safety gate |

Recommended parallelization: one person on Phase 1+2 (foundation, blocks
everyone else), one on Phase 3 voice, one on Phase 4 autopilot (can stub
against a fake IK until Phase 2 lands), one on Phase 5 schematic (fully
independent, do this anytime). Phase 3B only if core is solid with time
to spare.

---

## 5. State Store Shape

```ts
// lib/state/robotStore.ts
interface RobotState {
  jointAngles: Record<JointName, number>;   // radians, 7 joints incl. stylus_pitch
  endEffectorPose: { x: number; y: number; z: number }; // from stylus_tip frame
  mode: "manual" | "voice" | "autopilot" | "agent";
  log: Array<{ timestamp: number; source: CommandSource; command: MotionCommand; result: "ok" | "rejected"; reason?: string }>;
}
```

The `log` array is what we show on the dashboard during Phase 4 ("key 3:
reached, within 2.1mm ✅") and what backs the "reporting whether the action
succeeded... or why" requirement in Phase 3B.

---

## 6. Environment & Secrets

- `.env.local` (gitignored) holds `GEMINI_API_KEY` — never referenced from
  any client component, only from `app/api/agent/route.ts`.
- `.env.example` (committed) documents the required variable name with a
  placeholder, so any teammate can `cp .env.example .env.local` and drop in
  the key when it's shared.

---

## 7. Build Order (matches priority order in the problem-understanding doc)

1. Scaffold Next.js + TS + Tailwind + Zustand + Zod + Three.js/urdf-loader.
2. Phase 1: load URDF, render scene, live dashboard, render key panel.
3. Phase 2: IK solver + command bus/safety gate + joystick + keyboard.
4. Phase 4: PIN autopilot (reuses command bus — should be fast once Phase 2 lands).
5. Phase 3: deterministic voice control.
6. Phase 5: electrical schematic (parallel, anytime).
7. Phase 3B: agentic bonus, only with time remaining.
