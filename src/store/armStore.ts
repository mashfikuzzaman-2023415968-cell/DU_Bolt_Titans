import { create } from 'zustand';
import * as THREE from 'three';
import type { URDFRobot } from 'urdf-loader';
import type { CommandResult, CommandSource, KeyPanelConfig, LogEntry, MotionCommand, Vec3 } from '../lib/types';
import { getTipPosition, snapshotJointAngles, restoreJointAngles, solveIK } from '../lib/ik';
import { checkWorkspaceBounds } from '../lib/safety';
import { animateJointTransition } from '../lib/animate';
import { HOME_TARGET_M, TOUCH_TOLERANCE_M } from '../lib/constants';
import { hoverTarget } from '../lib/pinAutopilot';

let logId = 0;

export interface JointLimit {
  lower: number;
  upper: number;
}

interface ArmStoreState {
  robot: URDFRobot | null;
  keyPanel: KeyPanelConfig | null;
  jointAngles: Record<string, number>;
  jointLimits: Record<string, JointLimit>;
  tipPosition: Vec3;
  busy: boolean;
  activeSource: CommandSource | null;
  log: LogEntry[];

  init: (robot: URDFRobot, keyPanel: KeyPanelConfig) => void;
  executeCommand: (cmd: MotionCommand) => Promise<CommandResult>;
  resolveKeyTarget: (key: string) => Vec3 | null;
  pushLog: (source: CommandSource | 'system', level: LogEntry['level'], message: string) => void;
  clearLog: () => void;
}

// Read once from the URDF on load — per-joint (lower, upper) bounds in
// radians, sourced from the model itself rather than hardcoded, so the
// dashboard's limit-proximity bars can never disagree with what the IK
// solver and rotate_joint handler actually enforce.
function readJointLimits(robot: URDFRobot): Record<string, JointLimit> {
  const limits: Record<string, JointLimit> = {};
  for (const name of Object.keys(robot.joints)) {
    const limit = robot.joints[name]?.limit;
    if (limit) limits[name] = { lower: limit.lower, upper: limit.upper };
  }
  return limits;
}

function readRobotState(robot: URDFRobot): { jointAngles: Record<string, number>; tipPosition: Vec3 } {
  const jointAngles = snapshotJointAngles(robot);
  const tip = getTipPosition(robot);
  return { jointAngles, tipPosition: { x: tip.x, y: tip.y, z: tip.z } };
}

function resolveTargets(
  cmd: Extract<MotionCommand, { type: 'move_to' | 'move_delta' | 'touch_key' }>,
  robot: URDFRobot,
  resolveKeyTarget: (key: string) => Vec3 | null,
): Vec3[] | null {
  switch (cmd.type) {
    case 'move_to':
      return [cmd.target];
    case 'move_delta': {
      const tip = getTipPosition(robot);
      return [{ x: tip.x + cmd.delta.x, y: tip.y + cmd.delta.y, z: tip.z + cmd.delta.z }];
    }
    case 'touch_key': {
      const target = resolveKeyTarget(cmd.key);
      if (!target) return null;
      const hover = hoverTarget(target);
      // dip down to touch, then retract — leaves the stylus at a safe hover
      // height so the next command in a sequence (e.g. the next PIN digit)
      // never has to cross the panel surface to get there.
      return [hover, target, hover];
    }
  }
}

function describeAcceptedCommand(cmd: MotionCommand): string {
  switch (cmd.type) {
    case 'move_to':
      return `Moved to (${cmd.target.x.toFixed(3)}, ${cmd.target.y.toFixed(3)}, ${cmd.target.z.toFixed(3)}).`;
    case 'move_delta':
      return `Jogged by (${cmd.delta.x.toFixed(3)}, ${cmd.delta.y.toFixed(3)}, ${cmd.delta.z.toFixed(3)}).`;
    case 'touch_key':
      return `Touched key "${cmd.key}".`;
    case 'rotate_joint':
      return `Rotated ${cmd.joint}.`;
    case 'home':
      return 'Homed to ready pose.';
  }
}

export const useArmStore = create<ArmStoreState>()((set, get) => ({
  robot: null,
  keyPanel: null,
  jointAngles: {},
  jointLimits: {},
  tipPosition: { x: 0, y: 0, z: 0 },
  busy: false,
  activeSource: null,
  log: [],

  pushLog: (source, level, message) =>
    set((s) => ({
      log: [...s.log.slice(-49), { id: logId++, ts: Date.now(), source, level, message }],
    })),

  clearLog: () => set({ log: [] }),

  init: (robot, keyPanel) => {
    // The URDF's all-zero pose is a singular, fully-outstretched
    // configuration (tip straight up at max reach) — snap instantly to the
    // "ready" pose instead of animating from there, so the arm never
    // renders in that pose at all.
    const snapshot = snapshotJointAngles(robot);
    const homeResult = solveIK(robot, new THREE.Vector3(HOME_TARGET_M.x, HOME_TARGET_M.y, HOME_TARGET_M.z));
    if (!homeResult.success) {
      restoreJointAngles(robot, snapshot);
    }

    const { jointAngles, tipPosition } = readRobotState(robot);
    const jointLimits = readJointLimits(robot);
    set({ robot, keyPanel, jointAngles, jointLimits, tipPosition });
    get().pushLog('system', 'info', 'Robot and key panel loaded.');
  },

  resolveKeyTarget: (key) => {
    const cfg = get().keyPanel;
    const k = cfg?.keys[key];
    return k ? { ...k } : null;
  },

  /**
   * The single choke point every control surface routes through. Dashboard,
   * joystick, keyboard, voice, the PIN autopilot, and (if built) the
   * agentic layer all produce a MotionCommand and call this — nothing else
   * is allowed to touch robot.joints directly. Every cartesian target is
   * checked against workspace bounds before an IK solve is attempted, and
   * rejected commands leave the robot exactly where it was.
   */
  executeCommand: async (cmd) => {
    const { robot } = get();
    if (!robot) {
      return { accepted: false, reason: 'Robot not loaded yet.' };
    }

    set({ busy: true, activeSource: cmd.source });
    const syncFromRobot = () => set(readRobotState(robot));

    try {
      if (cmd.type === 'home') {
        // "Home" is just a move_to the ready-pose target — no bespoke
        // motion logic, same as every other cartesian command.
        return await get().executeCommand({ type: 'move_to', target: HOME_TARGET_M, source: cmd.source });
      }

      if (cmd.type === 'rotate_joint') {
        const joint = robot.joints[cmd.joint];
        if (!joint) {
          const reason = `Unknown joint "${cmd.joint}".`;
          get().pushLog(cmd.source, 'error', reason);
          return { accepted: false, reason };
        }
        const current = joint.angle as number;
        const requested = current + cmd.deltaRad;
        const limit = joint.limit;
        const inRange = !limit || (requested >= limit.lower - 1e-6 && requested <= limit.upper + 1e-6);

        if (!inRange && cmd.source === 'agent') {
          const reason = `Rejected: ${cmd.joint} target ${requested.toFixed(2)}rad exceeds limits [${limit.lower.toFixed(2)}, ${limit.upper.toFixed(2)}].`;
          get().pushLog(cmd.source, 'error', reason);
          return { accepted: false, reason };
        }
        const clamped = limit ? THREE.MathUtils.clamp(requested, limit.lower, limit.upper) : requested;

        const from = snapshotJointAngles(robot);
        const to = { ...from, [cmd.joint]: clamped };
        await animateJointTransition(robot, from, to, syncFromRobot);
        syncFromRobot();
        get().pushLog(cmd.source, 'success', `Rotated ${cmd.joint} to ${clamped.toFixed(2)}rad.`);
        return { accepted: true, finalPosition: get().tipPosition };
      }

      const targets = resolveTargets(cmd, robot, get().resolveKeyTarget);
      if (!targets) {
        const reason = cmd.type === 'touch_key' ? `Unknown key "${cmd.key}".` : 'Could not resolve target.';
        get().pushLog(cmd.source, 'error', reason);
        return { accepted: false, reason };
      }

      // One finalError per waypoint, so the reported positionError can point
      // at the waypoint that's actually meaningful for the command — for
      // touch_key that's the touch itself (index 1 of [hover, touch,
      // hover]), not the retract-hover the loop happens to finish on.
      const finalErrors: number[] = [];

      for (const target of targets) {
        const bounds = checkWorkspaceBounds(target);
        if (!bounds.ok) {
          get().pushLog(cmd.source, 'error', `Rejected: ${bounds.reason}`);
          return { accepted: false, reason: bounds.reason };
        }

        const snapshot = snapshotJointAngles(robot);
        const result = solveIK(robot, new THREE.Vector3(target.x, target.y, target.z));

        if (!result.success && result.finalError > TOUCH_TOLERANCE_M) {
          restoreJointAngles(robot, snapshot);
          syncFromRobot();
          const reason = `IK did not converge (residual ${(result.finalError * 1000).toFixed(1)}mm > ${TOUCH_TOLERANCE_M * 1000}mm tolerance).`;
          get().pushLog(cmd.source, 'error', reason);
          return { accepted: false, reason, positionError: result.finalError };
        }
        finalErrors.push(result.finalError);

        const solved = snapshotJointAngles(robot);
        restoreJointAngles(robot, snapshot); // rewind so the animation plays from the pre-move pose
        await animateJointTransition(robot, snapshot, solved, syncFromRobot);
        syncFromRobot();
      }

      const reportedIndex = cmd.type === 'touch_key' ? 1 : 0;
      const positionError = finalErrors[reportedIndex] ?? finalErrors[finalErrors.length - 1] ?? 0;

      get().pushLog(cmd.source, 'success', describeAcceptedCommand(cmd));
      return { accepted: true, finalPosition: get().tipPosition, positionError };
    } finally {
      set({ busy: false, activeSource: null });
    }
  },
}));
