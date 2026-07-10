"use client";

import { ComponentType, useMemo, useState } from "react";
import { useRobotStore, CommandSource, JointLimit } from "@/lib/state/robotStore";
import { JOINT_NAMES, JointName } from "@/lib/urdf/jointNames";
import { dispatchCommand } from "@/lib/commands/commandBus";
import { REACH_MAX, distanceFromBase } from "@/lib/kinematics/reach";
import { IK_TOLERANCE_MM } from "@/lib/kinematics/inverseKinematics";
import {
  MonitorIcon,
  JoystickIcon,
  KeyboardIcon,
  MicIcon,
  KeypadIcon,
  BotIcon,
  BrainIcon,
  RotateIcon,
  TrashIcon,
} from "@/components/icons";

const toDeg = (rad: number) => (rad * 180) / Math.PI;

const SOURCE_ICON: Record<CommandSource, ComponentType<{ className?: string }>> = {
  dashboard: MonitorIcon,
  joystick: JoystickIcon,
  keyboard: KeyboardIcon,
  voice: MicIcon,
  autopilot: KeypadIcon,
  agent: BrainIcon,
};

function SourceIcon({ source, className = "h-3.5 w-3.5" }: { source: CommandSource; className?: string }) {
  const Icon = SOURCE_ICON[source];
  return <Icon className={className} />;
}

/**
 * Dashboard doubles as the 5th "manual" input trigger (moveTo by direct
 * coordinate entry) — same dispatchCommand -> safety gate -> IK path as
 * every other control. Useful during the demo to show the safety gate
 * rejecting an out-of-reach target live (e.g. try x=5).
 */
function GoToForm() {
  const [x, setX] = useState("0.55");
  const [y, setY] = useState("0");
  const [z, setZ] = useState("0.3");

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    void dispatchCommand({
      type: "moveTo",
      target: { x: parseFloat(x), y: parseFloat(y), z: parseFloat(z) },
      source: "dashboard",
    });
  }

  const fields: Array<{ label: string; value: string; setter: (v: string) => void }> = [
    { label: "x", value: x, setter: setX },
    { label: "y", value: y, setter: setY },
    { label: "z", value: z, setter: setZ },
  ];

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-2">
      <div className="grid grid-cols-3 gap-2">
        {fields.map(({ label, value, setter }) => (
          <label key={label} className="flex flex-col gap-1 text-xs text-muted">
            {label}
            <input
              className="rounded bg-surface2 px-2 py-1 font-mono text-ink outline-none ring-1 ring-hairline focus:ring-accent2"
              value={value}
              onChange={(e) => setter(e.target.value)}
            />
          </label>
        ))}
      </div>
      <button
        type="submit"
        className="rounded-lg bg-accent2/15 px-2 py-1 text-xs font-medium text-accent2 transition-colors hover:bg-accent2/25"
      >
        Go To (moveTo)
      </button>
    </form>
  );
}

/**
 * How close a joint sits to either of its own URDF-declared limits, as a
 * 0-100% position across its full range. Surfacing this live is what would
 * have made the reach-boundary/joint-limit stalls (hit earlier in this
 * project) visible *before* a command got rejected, instead of only after.
 */
function jointProximity(angle: number, limit: JointLimit | undefined) {
  if (!limit) return { pct: 50, edgePct: 100, color: "bg-hairline" };
  const range = limit.upper - limit.lower;
  const pct = range > 0 ? ((angle - limit.lower) / range) * 100 : 50;
  const clamped = Math.min(100, Math.max(0, pct));
  const edgePct = Math.min(clamped, 100 - clamped); // distance to nearest edge, in %
  const color = edgePct < 3 ? "bg-danger" : edgePct < 10 ? "bg-accent" : "bg-success";
  return { pct: clamped, edgePct, color };
}

function JointRow({ name, angleRad, limit }: { name: JointName; angleRad: number; limit?: JointLimit }) {
  const { pct, edgePct, color } = jointProximity(angleRad, limit);
  const nearLimit = edgePct < 10;
  return (
    <div className="py-1">
      <div className="flex items-center justify-between">
        <span className="font-mono text-muted">{name}</span>
        <span className={`font-mono tabular-nums ${nearLimit ? "text-accent" : "text-ink"}`}>
          {toDeg(angleRad).toFixed(1)}°{nearLimit && " ⚠"}
        </span>
      </div>
      <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-surface2">
        <div
          className={`h-full ${color} transition-[width] duration-150`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

/**
 * Live dashboard: joint angles + limit-proximity bars, end-effector pose +
 * reach-utilization gauge, manual target entry, quick recovery actions,
 * command success/reject stats, and a color/icon-coded action log — all
 * read straight from robotStore (the same store every input method and the
 * 3D scene share), never recomputed independently.
 */
export default function Dashboard() {
  const jointAngles = useRobotStore((s) => s.jointAngles);
  const jointLimits = useRobotStore((s) => s.jointLimits);
  const ee = useRobotStore((s) => s.endEffectorPosition);
  const mode = useRobotStore((s) => s.mode);
  const busy = useRobotStore((s) => s.busy);
  const log = useRobotStore((s) => s.log);
  const clearLog = useRobotStore((s) => s.clearLog);

  const reachPct = useMemo(() => {
    const d = distanceFromBase(ee);
    return Math.min(100, (d / REACH_MAX) * 100);
  }, [ee]);
  const reachColor = reachPct > 95 ? "bg-danger" : reachPct > 85 ? "bg-accent" : "bg-accent2";

  const stats = useMemo(() => {
    const ok = log.filter((l) => l.result === "ok").length;
    const rejected = log.filter((l) => l.result === "rejected").length;
    const total = ok + rejected;
    return { ok, rejected, total, successRate: total > 0 ? (ok / total) * 100 : null };
  }, [log]);

  return (
    <div className="flex h-full w-full flex-col gap-5 overflow-y-auto p-4 text-sm">
      <div className="flex items-center justify-between">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-muted">Status</h2>
        <div
          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium ${
            busy
              ? "border-accent/30 bg-accent/15 text-accent"
              : "border-success/30 bg-success/15 text-success"
          }`}
        >
          <span
            className={`h-1.5 w-1.5 rounded-full ${busy ? "bg-accent animate-pulse" : "bg-success"}`}
          />
          {busy ? `moving — ${mode}` : "idle"}
        </div>
      </div>

      <div>
        <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">
          Joint Angles
        </h2>
        <div className="flex flex-col divide-y divide-hairline">
          {JOINT_NAMES.map((name) => (
            <JointRow
              key={name}
              name={name}
              angleRad={jointAngles[name] ?? 0}
              limit={jointLimits?.[name]}
            />
          ))}
        </div>
      </div>

      <div>
        <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">
          End-Effector (stylus_tip, base_link frame)
        </h2>
        <div className="grid grid-cols-3 gap-2 font-mono">
          <div className="rounded-lg border border-hairline bg-surface2 p-2 text-center">
            <div className="text-muted">x</div>
            <div className="text-ink">{ee.x.toFixed(4)}</div>
          </div>
          <div className="rounded-lg border border-hairline bg-surface2 p-2 text-center">
            <div className="text-muted">y</div>
            <div className="text-ink">{ee.y.toFixed(4)}</div>
          </div>
          <div className="rounded-lg border border-hairline bg-surface2 p-2 text-center">
            <div className="text-muted">z</div>
            <div className="text-ink">{ee.z.toFixed(4)}</div>
          </div>
        </div>
        <div className="mt-2">
          <div className="flex items-center justify-between font-mono text-xs text-muted">
            <span>reach used</span>
            <span>{reachPct.toFixed(0)}% of {REACH_MAX}m</span>
          </div>
          <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-surface2">
            <div className={`h-full ${reachColor} transition-[width] duration-150`} style={{ width: `${reachPct}%` }} />
          </div>
        </div>
      </div>

      <div>
        <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">
          Manual Target Entry
        </h2>
        <GoToForm />
      </div>

      <div>
        <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">
          Quick Actions
        </h2>
        <div className="flex gap-2">
          <button
            onClick={() => void dispatchCommand({ type: "resetHome", source: "dashboard" })}
            className="inline-flex items-center gap-1.5 rounded-lg border border-hairline bg-surface2 px-2 py-1 text-xs text-ink transition-colors hover:bg-hairline/40"
            title="Recover from a joint-limit stall or any stuck pose"
          >
            <RotateIcon /> Reset to Home
          </button>
          <button
            onClick={clearLog}
            className="inline-flex items-center gap-1.5 rounded-lg border border-hairline bg-surface2 px-2 py-1 text-xs text-ink transition-colors hover:bg-hairline/40"
          >
            <TrashIcon /> Clear Log
          </button>
        </div>
      </div>

      <div>
        <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">
          Active Input Mode
        </h2>
        <div className="inline-flex items-center gap-1.5 rounded-lg bg-accent2/15 px-2 py-1 font-mono text-accent2">
          <SourceIcon source={mode} />
          {mode}
        </div>
      </div>

      <div>
        <div className="mb-2 flex items-baseline justify-between">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-muted">
            Command Stats
          </h2>
          <span className="font-mono text-[10px] text-muted">solver tolerance {IK_TOLERANCE_MM.toFixed(2)}mm</span>
        </div>
        <div className="grid grid-cols-3 gap-2 font-mono text-xs">
          <div className="rounded-lg border border-hairline bg-surface2 p-2 text-center">
            <div className="text-muted">ok</div>
            <div className="text-success">{stats.ok}</div>
          </div>
          <div className="rounded-lg border border-hairline bg-surface2 p-2 text-center">
            <div className="text-muted">rejected</div>
            <div className="text-danger">{stats.rejected}</div>
          </div>
          <div className="rounded-lg border border-hairline bg-surface2 p-2 text-center">
            <div className="text-muted">success rate</div>
            <div className="text-ink">{stats.successRate === null ? "—" : `${stats.successRate.toFixed(0)}%`}</div>
          </div>
        </div>
      </div>

      <div className="flex-1">
        <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">
          Action Log
        </h2>
        <div className="flex flex-col-reverse gap-1 font-mono text-xs">
          {log.length === 0 && (
            <div className="text-muted">No commands yet.</div>
          )}
          {log.map((entry, i) => (
            <div
              key={i}
              className={`flex items-start gap-1.5 ${entry.result === "ok" ? "text-ink" : "text-danger"}`}
            >
              <SourceIcon source={entry.source} className="mt-0.5 h-3 w-3 flex-shrink-0" />
              <span>[{entry.source}] {entry.message}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
