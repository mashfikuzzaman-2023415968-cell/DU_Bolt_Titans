import { useMemo, useState, type ComponentType } from 'react';
import { useArmStore, type JointLimit } from '../store/armStore';
import { IK_CHAIN } from '../lib/ik';
import { WORKSPACE_BOUNDS } from '../lib/safety';
import type { CommandSource } from '../lib/types';
import { MonitorIcon, JoystickIcon, KeyboardIcon, MicIcon, KeypadIcon, BrainIcon, RotateIcon, TrashIcon } from './icons';

const JOINT_LABELS: Record<string, string> = {
  joint_1: 'J1 base yaw',
  joint_2: 'J2 shoulder',
  joint_3: 'J3 elbow',
  joint_4: 'J4 forearm roll',
  joint_5: 'J5 wrist pitch',
  joint_6: 'J6 tool roll',
  stylus_pitch: 'J7 stylus pitch',
};

const SOURCE_ICON: Record<CommandSource, ComponentType<{ className?: string }>> = {
  dashboard: MonitorIcon,
  joystick: JoystickIcon,
  keyboard: KeyboardIcon,
  voice: MicIcon,
  autopilot: KeypadIcon,
  agent: BrainIcon,
};

function SourceIcon({ source, className = 'h-3 w-3' }: { source: CommandSource | 'system'; className?: string }) {
  if (source === 'system') return null;
  const Icon = SOURCE_ICON[source];
  return <Icon className={className} />;
}

const toDeg = (rad: number) => (rad * 180) / Math.PI;

/**
 * How close a joint sits to either of its own URDF-declared limits, as a
 * 0-100% position across its full range. Surfacing this live is what makes
 * a jog stalling at a joint limit legible *before* a command gets rejected,
 * not just after — studied from a teammate's (taeen) branch.
 */
function jointProximity(angle: number, limit: JointLimit | undefined) {
  if (!limit) return { pct: 50, edgePct: 100, color: 'bg-hairline' };
  const range = limit.upper - limit.lower;
  const pct = range > 0 ? ((angle - limit.lower) / range) * 100 : 50;
  const clamped = Math.min(100, Math.max(0, pct));
  const edgePct = Math.min(clamped, 100 - clamped);
  const color = edgePct < 3 ? 'bg-danger' : edgePct < 10 ? 'bg-accent' : 'bg-success';
  return { pct: clamped, edgePct, color };
}

function JointRow({ name, angleRad, limit }: { name: string; angleRad: number; limit?: JointLimit }) {
  const { pct, edgePct, color } = jointProximity(angleRad, limit);
  const nearLimit = edgePct < 10;
  return (
    <div className="py-1">
      <div className="flex items-center justify-between text-xs">
        <span className="font-mono text-muted">{JOINT_LABELS[name] ?? name}</span>
        <span className={`font-mono tabular-nums ${nearLimit ? 'text-accent' : 'text-ink'}`}>
          {toDeg(angleRad).toFixed(1)}°{nearLimit && ' ⚠'}
        </span>
      </div>
      <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-surface2">
        <div className={`h-full ${color} transition-[width] duration-150`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

/**
 * Dashboard doubles as a 6th "manual" input trigger (moveTo by direct
 * coordinate entry) — same executeCommand -> safety gate -> IK path as
 * every other control. Useful during the demo to show the safety gate
 * rejecting an out-of-reach target live (e.g. try x=5).
 */
function GoToForm() {
  const executeCommand = useArmStore((s) => s.executeCommand);
  const [x, setX] = useState('0.4');
  const [y, setY] = useState('0');
  const [z, setZ] = useState('0.35');

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    void executeCommand({
      type: 'move_to',
      target: { x: parseFloat(x) || 0, y: parseFloat(y) || 0, z: parseFloat(z) || 0 },
      source: 'dashboard',
    });
  }

  const fields: Array<{ label: string; value: string; setter: (v: string) => void }> = [
    { label: 'x', value: x, setter: setX },
    { label: 'y', value: y, setter: setY },
    { label: 'z', value: z, setter: setZ },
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
        Go To (move_to)
      </button>
    </form>
  );
}

export default function Dashboard() {
  const jointAngles = useArmStore((s) => s.jointAngles);
  const jointLimits = useArmStore((s) => s.jointLimits);
  const tipPosition = useArmStore((s) => s.tipPosition);
  const busy = useArmStore((s) => s.busy);
  const activeSource = useArmStore((s) => s.activeSource);
  const log = useArmStore((s) => s.log);
  const clearLog = useArmStore((s) => s.clearLog);
  const executeCommand = useArmStore((s) => s.executeCommand);

  const reachPct = useMemo(() => {
    const { center, maxRadius } = WORKSPACE_BOUNDS;
    const d = Math.hypot(tipPosition.x - center.x, tipPosition.y - center.y, tipPosition.z - center.z);
    return Math.min(100, (d / maxRadius) * 100);
  }, [tipPosition]);
  const reachColor = reachPct > 95 ? 'bg-danger' : reachPct > 85 ? 'bg-accent' : 'bg-accent2';

  const stats = useMemo(() => {
    const ok = log.filter((l) => l.level === 'success').length;
    const rejected = log.filter((l) => l.level === 'error').length;
    const total = ok + rejected;
    return { ok, rejected, total, successRate: total > 0 ? (ok / total) * 100 : null };
  }, [log]);

  return (
    <div className="flex h-full w-full flex-col gap-5 overflow-y-auto p-4 text-sm">
      <div className="flex items-center justify-between">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-muted">Status</h2>
        <div
          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium ${
            busy ? 'border-accent/30 bg-accent/15 text-accent' : 'border-success/30 bg-success/15 text-success'
          }`}
        >
          <span className={`h-1.5 w-1.5 rounded-full ${busy ? 'bg-accent animate-pulse' : 'bg-success'}`} />
          {busy ? `moving — ${activeSource}` : 'idle'}
        </div>
      </div>

      <div>
        <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">Joint Angles</h2>
        <div className="flex flex-col divide-y divide-hairline">
          {IK_CHAIN.map((name) => (
            <JointRow key={name} name={name} angleRad={jointAngles[name] ?? 0} limit={jointLimits[name]} />
          ))}
        </div>
      </div>

      <div>
        <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">
          End-Effector (stylus_tip, base_link frame)
        </h2>
        <div className="grid grid-cols-3 gap-2 font-mono">
          {(['x', 'y', 'z'] as const).map((axis) => (
            <div key={axis} className="rounded-lg border border-hairline bg-surface2 p-2 text-center">
              <div className="text-muted">{axis}</div>
              <div className="text-ink">{tipPosition[axis].toFixed(4)}</div>
            </div>
          ))}
        </div>
        <div className="mt-2">
          <div className="flex items-center justify-between font-mono text-xs text-muted">
            <span>reach used</span>
            <span>
              {reachPct.toFixed(0)}% of {WORKSPACE_BOUNDS.maxRadius}m
            </span>
          </div>
          <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-surface2">
            <div className={`h-full ${reachColor} transition-[width] duration-150`} style={{ width: `${reachPct}%` }} />
          </div>
        </div>
      </div>

      <div>
        <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">Manual Target Entry</h2>
        <GoToForm />
      </div>

      <div>
        <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">Quick Actions</h2>
        <div className="flex gap-2">
          <button
            onClick={() => void executeCommand({ type: 'home', source: 'dashboard' })}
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
        <div className="mb-2 flex items-baseline justify-between">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-muted">Command Stats</h2>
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
            <div className="text-ink">{stats.successRate === null ? '—' : `${stats.successRate.toFixed(0)}%`}</div>
          </div>
        </div>
      </div>

      <div className="flex-1">
        <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">Pipeline Activity</h2>
        <div className="flex flex-col-reverse gap-1 font-mono text-xs">
          {log.length === 0 && <div className="text-muted">No commands yet.</div>}
          {log.map((entry) => (
            <div key={entry.id} className={`flex items-start gap-1.5 ${entry.level === 'error' ? 'text-danger' : entry.level === 'success' ? 'text-ink' : 'text-muted'}`}>
              <SourceIcon source={entry.source} className="mt-0.5 h-3 w-3 flex-shrink-0" />
              <span>
                [{entry.source}] {entry.message}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
