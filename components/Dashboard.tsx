"use client";

import { useMemo, useState } from "react";
import { useRobotStore, CommandSource, JointLimit } from "@/lib/state/robotStore";
import { JOINT_NAMES, JointName } from "@/lib/urdf/jointNames";
import { dispatchCommand } from "@/lib/commands/commandBus";
import { REACH_MAX, distanceFromBase } from "@/lib/kinematics/reach";

const toDeg = (rad: number) => (rad * 180) / Math.PI;

const SOURCE_ICON: Record<CommandSource, string> = {
  dashboard: "🖥️",
  joystick: "🕹️",
  keyboard: "⌨️",
  voice: "🎤",
  autopilot: "🤖",
  agent: "🧠",
};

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
    dispatchCommand({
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
          <label key={label} className="flex flex-col gap-1 text-xs text-neutral-500">
            {label}
            <input
              className="rounded bg-neutral-900 px-2 py-1 font-mono text-neutral-200 outline-none ring-1 ring-neutral-800 focus:ring-blue-600"
              value={value}
              onChange={(e) => setter(e.target.value)}
            />
          </label>
        ))}
      </div>
      <button
        type="submit"
        className="rounded bg-blue-900 px-2 py-1 text-xs text-blue-200 hover:bg-blue-800"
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
  if (!limit) return { pct: 50, edgePct: 100, color: "bg-neutral-700" };
  const range = limit.upper - limit.lower;
  const pct = range > 0 ? ((angle - limit.lower) / range) * 100 : 50;
  const clamped = Math.min(100, Math.max(0, pct));
  const edgePct = Math.min(clamped, 100 - clamped); // distance to nearest edge, in %
  const color = edgePct < 3 ? "bg-red-500" : edgePct < 10 ? "bg-amber-500" : "bg-emerald-500";
  return { pct: clamped, edgePct, color };
}

function JointRow({ name, angleRad, limit }: { name: JointName; angleRad: number; limit?: JointLimit }) {
  const { pct, edgePct, color } = jointProximity(angleRad, limit);
  const nearLimit = edgePct < 10;
  return (
    <div className="py-1">
      <div className="flex items-center justify-between">
        <span className="font-mono text-neutral-400">{name}</span>
        <span className={`font-mono tabular-nums ${nearLimit ? "text-amber-400" : ""}`}>
          {toDeg(angleRad).toFixed(1)}°{nearLimit && " ⚠"}
        </span>
      </div>
      <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-neutral-800">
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
  const log = useRobotStore((s) => s.log);
  const clearLog = useRobotStore((s) => s.clearLog);

  const reachPct = useMemo(() => {
    const d = distanceFromBase(ee);
    return Math.min(100, (d / REACH_MAX) * 100);
  }, [ee]);
  const reachColor = reachPct > 95 ? "bg-red-500" : reachPct > 85 ? "bg-amber-500" : "bg-blue-500";

  const stats = useMemo(() => {
    const ok = log.filter((l) => l.result === "ok").length;
    const rejected = log.filter((l) => l.result === "rejected").length;
    const total = ok + rejected;
    return { ok, rejected, total, successRate: total > 0 ? (ok / total) * 100 : null };
  }, [log]);

  return (
    <div className="flex h-full w-full flex-col gap-4 overflow-y-auto p-4 text-sm">
      <div>
        <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-neutral-400">
          Joint Angles
        </h2>
        <div className="flex flex-col divide-y divide-neutral-800">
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
        <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-neutral-400">
          End-Effector (stylus_tip, base_link frame)
        </h2>
        <div className="grid grid-cols-3 gap-2 font-mono">
          <div className="rounded bg-neutral-900 p-2 text-center">
            <div className="text-neutral-500">x</div>
            <div>{ee.x.toFixed(4)}</div>
          </div>
          <div className="rounded bg-neutral-900 p-2 text-center">
            <div className="text-neutral-500">y</div>
            <div>{ee.y.toFixed(4)}</div>
          </div>
          <div className="rounded bg-neutral-900 p-2 text-center">
            <div className="text-neutral-500">z</div>
            <div>{ee.z.toFixed(4)}</div>
          </div>
        </div>
        <div className="mt-2">
          <div className="flex items-center justify-between font-mono text-xs text-neutral-500">
            <span>reach used</span>
            <span>{reachPct.toFixed(0)}% of {REACH_MAX}m</span>
          </div>
          <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-neutral-800">
            <div className={`h-full ${reachColor} transition-[width] duration-150`} style={{ width: `${reachPct}%` }} />
          </div>
        </div>
      </div>

      <div>
        <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-neutral-400">
          Manual Target Entry
        </h2>
        <GoToForm />
      </div>

      <div>
        <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-neutral-400">
          Quick Actions
        </h2>
        <div className="flex gap-2">
          <button
            onClick={() => dispatchCommand({ type: "resetHome", source: "dashboard" })}
            className="rounded bg-neutral-800 px-2 py-1 text-xs text-neutral-200 hover:bg-neutral-700"
            title="Recover from a joint-limit stall or any stuck pose"
          >
            ⟲ Reset to Home
          </button>
          <button
            onClick={clearLog}
            className="rounded bg-neutral-800 px-2 py-1 text-xs text-neutral-200 hover:bg-neutral-700"
          >
            Clear Log
          </button>
        </div>
      </div>

      <div>
        <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-neutral-400">
          Active Input Mode
        </h2>
        <div className="inline-flex items-center gap-1 rounded bg-blue-950 px-2 py-1 font-mono text-blue-300">
          <span>{SOURCE_ICON[mode]}</span>
          {mode}
        </div>
      </div>

      <div>
        <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-neutral-400">
          Command Stats
        </h2>
        <div className="grid grid-cols-3 gap-2 font-mono text-xs">
          <div className="rounded bg-neutral-900 p-2 text-center">
            <div className="text-neutral-500">ok</div>
            <div className="text-emerald-400">{stats.ok}</div>
          </div>
          <div className="rounded bg-neutral-900 p-2 text-center">
            <div className="text-neutral-500">rejected</div>
            <div className="text-red-400">{stats.rejected}</div>
          </div>
          <div className="rounded bg-neutral-900 p-2 text-center">
            <div className="text-neutral-500">success rate</div>
            <div>{stats.successRate === null ? "—" : `${stats.successRate.toFixed(0)}%`}</div>
          </div>
        </div>
      </div>

      <div className="flex-1">
        <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-neutral-400">
          Action Log
        </h2>
        <div className="flex flex-col-reverse gap-1 font-mono text-xs">
          {log.length === 0 && (
            <div className="text-neutral-600">No commands yet.</div>
          )}
          {log.map((entry, i) => (
            <div
              key={i}
              className={entry.result === "ok" ? "text-neutral-300" : "text-red-400"}
            >
              {SOURCE_ICON[entry.source]} [{entry.source}] {entry.message}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
