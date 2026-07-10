export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export type CommandSource =
  | 'dashboard'
  | 'joystick'
  | 'keyboard'
  | 'voice'
  | 'autopilot'
  | 'agent';

/**
 * Every control surface (joystick, keyboard, voice, autopilot, the optional
 * agent) reduces its input down to one of these. Nothing outside the arm
 * store is allowed to touch joint angles directly.
 */
export type MotionCommand =
  | { type: 'move_delta'; delta: Vec3; source: CommandSource }
  | { type: 'move_to'; target: Vec3; source: CommandSource }
  | { type: 'rotate_joint'; joint: string; deltaRad: number; source: CommandSource }
  | { type: 'touch_key'; key: string; source: CommandSource }
  | { type: 'home'; source: CommandSource };

export interface CommandResult {
  accepted: boolean;
  reason?: string;
  finalPosition?: Vec3;
  positionError?: number;
}

export interface KeyPanelConfig {
  frame: string;
  units: string;
  approach_axis: string;
  keys: Record<string, Vec3>;
}

export interface LogEntry {
  id: number;
  ts: number;
  source: CommandSource | 'system';
  level: 'info' | 'success' | 'error';
  message: string;
}
