import * as THREE from "three";
import { MotionCommand, MotionCommandSchema } from "./schema";
import { checkTargetSafety } from "./safetyGate";
import { solveIK, IK_TOLERANCE_MM } from "@/lib/kinematics/inverseKinematics";
import { getEndEffectorPosition, setJointAngles, getJointAngles, IK_JOINTS } from "@/lib/kinematics/forwardKinematics";
import { animateJointTransition } from "@/lib/kinematics/animate";
import { clampToJointLimit } from "@/lib/kinematics/jointLimits";
import { getRobotContext } from "@/lib/state/robotRegistry";
import { useRobotStore } from "@/lib/state/robotStore";
import { JOINT_NAMES, JointName } from "@/lib/urdf/jointNames";
import { HOME_ANGLES } from "@/lib/urdf/homePose";

function snapshotAllJoints(robot: import("urdf-loader").URDFRobot): Record<JointName, number> {
  const snap = {} as Record<JointName, number>;
  for (const name of JOINT_NAMES) snap[name] = (robot.joints[name]?.angle as number) ?? 0;
  return snap;
}

export interface DispatchResult {
  ok: boolean;
  reason?: string;
  finalPosition?: { x: number; y: number; z: number };
}

/**
 * dispatchCommand is THE single entry point for every motion trigger in the
 * app (dashboard, joystick, keyboard, voice, autopilot, and the optional
 * agentic layer). No component may call solveIK or write robot.setJointValue
 * directly — everything routes through here:
 *
 *   raw input -> Zod schema validation -> deterministic safety gate
 *             -> IK solve -> robotStore update (log + live state)
 *
 * This is what makes "one pipeline, many triggers" true in the code, not
 * just in the pitch — see ARCHITECTURE.md Section 3.
 */
export async function dispatchCommand(raw: unknown): Promise<DispatchResult> {
  const { appendLog, setMode, setBusy } = useRobotStore.getState();
  const { robot, keyConfig } = getRobotContext();

  const parsed = MotionCommandSchema.safeParse(raw);
  if (!parsed.success) {
    const reason = `malformed command: ${parsed.error.issues.map((i) => i.message).join("; ")}`;
    appendLog({ source: "dashboard", message: reason, result: "rejected" });
    return { ok: false, reason };
  }

  const command: MotionCommand = parsed.data;
  setMode(command.source);

  if (!robot) {
    const reason = "robot not loaded yet — command ignored";
    appendLog({ source: command.source, message: reason, result: "rejected" });
    return { ok: false, reason };
  }

  // --- resetHome: known-safe direct joint target, bypasses IK entirely ---
  // Recovery action for when the arm gets stuck against a joint limit
  // (e.g. mid-solve stalls) — always available, regardless of input source.
  if (command.type === "resetHome") {
    setBusy(true);
    await animateJointTransition(robot, snapshotAllJoints(robot), HOME_ANGLES as Record<string, number>);
    setBusy(false);
    appendLog({ source: command.source, message: "reset to home pose", result: "ok" });
    return { ok: true };
  }

  // --- rotateJoint bypasses positional IK entirely: single-joint animated write ---
  if (command.type === "rotateJoint") {
    const joint = robot.joints[command.joint];
    if (!joint) {
      const reason = `unknown joint "${command.joint}"`;
      appendLog({ source: command.source, message: reason, result: "rejected" });
      return { ok: false, reason };
    }
    const deltaRad = (command.deltaDeg * Math.PI) / 180;
    const requested = (joint.angle as number) + deltaRad;
    const clamped = clampToJointLimit(robot, command.joint, requested);

    setBusy(true);
    await animateJointTransition(robot, { [command.joint]: joint.angle as number }, { [command.joint]: clamped });
    setBusy(false);

    const rejectedByLimit = Math.abs(clamped - requested) > 1e-6;
    appendLog({
      source: command.source,
      message: rejectedByLimit
        ? `${command.joint} clamped to joint limit (${((clamped * 180) / Math.PI).toFixed(1)}°)`
        : `${command.joint} -> ${((clamped * 180) / Math.PI).toFixed(1)}°`,
      result: "ok",
    });
    return { ok: true };
  }

  // --- resolve moveTo / jog / touchKey into a target (x,y,z) ---
  let target: THREE.Vector3;

  if (command.type === "moveTo") {
    target = new THREE.Vector3(command.target.x, command.target.y, command.target.z);
  } else if (command.type === "jog") {
    const current = getEndEffectorPosition(robot);
    target = current.clone().add(
      new THREE.Vector3(command.delta.x ?? 0, command.delta.y ?? 0, command.delta.z ?? 0),
    );
  } else {
    // touchKey
    const keyPos = keyConfig?.keys[command.key];
    if (!keyPos) {
      const reason = `unknown key "${command.key}" — not present in key.config.json`;
      appendLog({ source: command.source, message: reason, result: "rejected" });
      return { ok: false, reason };
    }
    target = new THREE.Vector3(keyPos.x, keyPos.y, keyPos.z);
  }

  // --- deterministic safety gate: same checks for every source, including "agent" ---
  const safety = checkTargetSafety(target);
  if (!safety.ok) {
    appendLog({ source: command.source, message: safety.reason ?? "rejected by safety gate", result: "rejected" });
    return { ok: false, reason: safety.reason };
  }

  // --- IK solve against a detached snapshot, then animate smoothly into the
  // solved pose (studied from Sara's branch: solving instantly and only
  // *displaying* an eased interpolation avoids ever discarding a converged
  // solve, and keeps the touch error the same 0.5mm-tolerance number the
  // solver already guarantees — animation never touches accuracy, only the
  // path the arm visibly takes to get there). ---
  const before = getJointAngles(robot);
  const result = solveIK(robot, target);

  if (!result.converged) {
    setJointAngles(robot, before); // roll back — never leave the arm in a half-solved pose
    const reason = `IK did not converge (final error ${(result.error * 1000).toFixed(1)}mm, tolerance ${IK_TOLERANCE_MM.toFixed(2)}mm, after ${result.iterations} iterations) — command rejected`;
    appendLog({ source: command.source, message: reason, result: "rejected" });
    return { ok: false, reason };
  }

  const solved = result.angles;
  setJointAngles(robot, before); // rewind so the animation plays from the pre-move pose

  const fromMap: Record<string, number> = {};
  const toMap: Record<string, number> = {};
  IK_JOINTS.forEach((name, i) => {
    fromMap[name] = before[i];
    toMap[name] = solved[i];
  });

  setBusy(true);
  await animateJointTransition(robot, fromMap, toMap);
  setBusy(false);

  const finalPos = getEndEffectorPosition(robot);
  appendLog({
    source: command.source,
    message: `moved to (${finalPos.x.toFixed(3)}, ${finalPos.y.toFixed(3)}, ${finalPos.z.toFixed(3)}) — error ${(result.error * 1000).toFixed(2)}mm (tolerance ${IK_TOLERANCE_MM.toFixed(2)}mm), ${result.iterations} iter`,
    result: "ok",
  });

  return { ok: true, finalPosition: { x: finalPos.x, y: finalPos.y, z: finalPos.z } };
}
