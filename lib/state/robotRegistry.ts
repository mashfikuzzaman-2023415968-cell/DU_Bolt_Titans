import { URDFRobot } from "urdf-loader";
import { KeyConfig } from "@/lib/urdf/loadRobot";

/**
 * Scene3D owns the actual THREE.js/urdf-loader robot instance (it needs to,
 * since it also owns the render loop). Every other input component
 * (joystick, keyboard, voice, autopilot, agent) needs a handle to that same
 * robot to dispatch commands against — this small registry is that handle,
 * so we don't have to lift the robot into React state (which would trigger
 * re-renders on every joint change) or prop-drill it through the tree.
 */
interface Registry {
  robot: URDFRobot | null;
  keyConfig: KeyConfig | null;
}

const registry: Registry = { robot: null, keyConfig: null };
const readyListeners = new Set<() => void>();

export function registerRobot(robot: URDFRobot, keyConfig: KeyConfig) {
  registry.robot = robot;
  registry.keyConfig = keyConfig;
  readyListeners.forEach((cb) => cb());
}

export function getRobotContext(): Registry {
  return registry;
}

export function isRobotReady(): boolean {
  return registry.robot !== null && registry.keyConfig !== null;
}

/** Returns an unsubscribe function; fires immediately if already ready. */
export function onRobotReady(cb: () => void): () => void {
  readyListeners.add(cb);
  if (isRobotReady()) cb();
  return () => readyListeners.delete(cb);
}
