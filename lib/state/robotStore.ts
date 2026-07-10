import { create } from "zustand";
import { JOINT_NAMES, JointName } from "@/lib/urdf/jointNames";

export type CommandSource =
  | "dashboard"
  | "joystick"
  | "keyboard"
  | "voice"
  | "autopilot"
  | "agent";

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface LogEntry {
  timestamp: number;
  source: CommandSource;
  message: string;
  result: "ok" | "rejected";
}

export interface JointLimit {
  lower: number;
  upper: number;
}

interface RobotState {
  /** Joint angles in radians, keyed by URDF joint name (7 joints, see jointNames.ts). */
  jointAngles: Record<JointName, number>;
  /** Per-joint (lower, upper) bounds in radians, read once from the URDF on load. */
  jointLimits: Record<JointName, JointLimit> | null;
  /** End-effector (stylus_tip frame) position in meters, base_link frame. */
  endEffectorPosition: Vec3;
  /** Which input mode last drove the arm — for the dashboard/UI to highlight. */
  mode: CommandSource;
  /** True while a command's eased joint animation is actively playing. */
  busy: boolean;
  log: LogEntry[];

  setJointAngles: (angles: Partial<Record<JointName, number>>) => void;
  setJointLimits: (limits: Record<JointName, JointLimit>) => void;
  setEndEffectorPosition: (pos: Vec3) => void;
  setMode: (mode: CommandSource) => void;
  setBusy: (busy: boolean) => void;
  appendLog: (entry: Omit<LogEntry, "timestamp">) => void;
  clearLog: () => void;
}

const initialJointAngles = JOINT_NAMES.reduce(
  (acc, name) => ({ ...acc, [name]: 0 }),
  {} as Record<JointName, number>,
);

export const useRobotStore = create<RobotState>((set) => ({
  jointAngles: initialJointAngles,
  jointLimits: null,
  endEffectorPosition: { x: 0, y: 0, z: 0 },
  mode: "dashboard",
  busy: false,
  log: [],

  setJointAngles: (angles) =>
    set((state) => ({ jointAngles: { ...state.jointAngles, ...angles } })),

  setJointLimits: (limits) => set({ jointLimits: limits }),

  setEndEffectorPosition: (pos) => set({ endEffectorPosition: pos }),

  setMode: (mode) => set({ mode }),

  setBusy: (busy) => set({ busy }),

  appendLog: (entry) =>
    set((state) => ({
      // keep the log bounded so it doesn't grow unbounded during a long demo
      log: [...state.log.slice(-49), { ...entry, timestamp: Date.now() }],
    })),

  clearLog: () => set({ log: [] }),
}));
