"use client";

import { useState } from "react";
import { useRobotStore } from "@/lib/state/robotStore";
import { JOINT_NAMES } from "@/lib/urdf/jointNames";
import { dispatchCommand } from "@/lib/commands/commandBus";

const toDeg = (rad: number) => (rad * 180) / Math.PI;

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
 * Phase 1 dashboard: live joint angles + end-effector pose, read straight
 * from robotStore (the same store every input method and the 3D scene share)
 * — never recomputed independently, so what's shown always matches what's true.
 */
export default function Dashboard() {
  const jointAngles = useRobotStore((s) => s.jointAngles);
  const ee = useRobotStore((s) => s.endEffectorPosition);
  const mode = useRobotStore((s) => s.mode);
  const log = useRobotStore((s) => s.log);

  return (
    <div className="flex h-full w-full flex-col gap-4 overflow-y-auto p-4 text-sm">
      <div>
        <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-neutral-400">
          Joint Angles
        </h2>
        <table className="w-full border-collapse text-left">
          <tbody>
            {JOINT_NAMES.map((name) => (
              <tr key={name} className="border-b border-neutral-800">
                <td className="py-1 pr-2 font-mono text-neutral-400">{name}</td>
                <td className="py-1 text-right font-mono tabular-nums">
                  {toDeg(jointAngles[name] ?? 0).toFixed(1)}°
                </td>
              </tr>
            ))}
          </tbody>
        </table>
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
      </div>

      <div>
        <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-neutral-400">
          Manual Target Entry
        </h2>
        <GoToForm />
      </div>

      <div>
        <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-neutral-400">
          Active Input Mode
        </h2>
        <div className="inline-block rounded bg-blue-950 px-2 py-1 font-mono text-blue-300">
          {mode}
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
              className={
                entry.result === "ok" ? "text-neutral-300" : "text-red-400"
              }
            >
              [{entry.source}] {entry.message}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
