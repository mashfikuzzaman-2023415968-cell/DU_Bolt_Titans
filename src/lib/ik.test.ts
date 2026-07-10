// @vitest-environment jsdom
//
// Loads the real public/robot/6_dof_arm.urdf and key.config.json (no
// mocks) and runs the actual solveIK() the app uses, in plain Node under
// jsdom (jsdom only supplies DOMParser for urdf-loader's XML parsing — no
// WebGL/canvas needed, nothing here renders). Pattern studied from a
// teammate's (taeen) branch.
import { readFileSync } from 'fs';
import { join } from 'path';
import { describe, expect, it } from 'vitest';
import URDFLoader from 'urdf-loader';
import type { URDFRobot } from 'urdf-loader';
import * as THREE from 'three';
import { solveIK, getTipPosition, IK_CHAIN } from './ik';
import { checkWorkspaceBounds, WORKSPACE_BOUNDS } from './safety';
import { TOUCH_TOLERANCE_M } from './constants';
import type { KeyPanelConfig } from './types';

const URDF_PATH = join(__dirname, '../../public/robot/6_dof_arm.urdf');
const KEY_CONFIG_PATH = join(__dirname, '../../public/robot/key.config.json');

function loadRobotSync(): URDFRobot {
  const urdfText = readFileSync(URDF_PATH, 'utf-8');
  const loader = new URDFLoader();
  return loader.parse(urdfText);
}

function loadKeyConfigSync(): KeyPanelConfig {
  return JSON.parse(readFileSync(KEY_CONFIG_PATH, 'utf-8'));
}

describe('IK against the real test panel (public/robot/key.config.json)', () => {
  const robot = loadRobotSync();
  const keyConfig = loadKeyConfigSync();

  it('loaded all 6 panel keys from the config file', () => {
    expect(Object.keys(keyConfig.keys).sort()).toEqual(['1', '2', '3', '4', '5', '6']);
  });

  for (const [key, pos] of Object.entries(keyConfig.keys)) {
    it(`reaches key "${key}" at (${pos.x}, ${pos.y}, ${pos.z}) within ±5mm`, () => {
      const target = new THREE.Vector3(pos.x, pos.y, pos.z);
      const result = solveIK(robot, target);

      expect(result.success).toBe(true);
      expect(result.finalError).toBeLessThanOrEqual(TOUCH_TOLERANCE_M);

      const finalPos = getTipPosition(robot);
      expect(finalPos.distanceTo(target)).toBeLessThanOrEqual(TOUCH_TOLERANCE_M);
    });
  }

  it('solves a full 6-key PIN sequence back-to-back, warm-starting from the previous pose', () => {
    // Mirrors what PinEntryPanel.tsx actually does via armStore: each solve
    // starts from wherever the arm ended up after the previous key, not
    // from a reset pose. Catches any drift/degeneracy that only shows up
    // over a sequence.
    const pin = ['1', '3', '5', '2', '4', '6'];
    for (const digit of pin) {
      const pos = keyConfig.keys[digit];
      const target = new THREE.Vector3(pos.x, pos.y, pos.z);
      const result = solveIK(robot, target);
      expect(result.success).toBe(true);
      expect(result.finalError).toBeLessThanOrEqual(TOUCH_TOLERANCE_M);
    }
  });
});

describe('IK across a broader sweep of the reachable workspace', () => {
  const robot = loadRobotSync();

  // Mid-workspace points across several angles/heights around the base —
  // broader coverage than the 6 fixed panel keys, deliberately not right at
  // the reach envelope's own min/max radius (those are known to be
  // kinematically marginal once joint limits are accounted for, and the
  // app never targets those extremes anyway — jog deltas and PIN panel
  // keys all live comfortably inside this sweep).
  const SYNTHETIC_CASES: Array<{ label: string; x: number; y: number; z: number }> = [
    { label: 'close-in, +X', x: 0.3, y: 0, z: 0.3 },
    { label: 'mid-reach, +X+Y', x: 0.6, y: 0.3, z: 0.3 },
    { label: 'mid-reach, +X-Y', x: 0.6, y: -0.3, z: 0.3 },
    { label: 'mid-reach, -X', x: -0.6, y: 0, z: 0.3 },
    { label: 'mid-reach, high Z', x: 0.4, y: 0, z: 0.9 },
    { label: 'mid-reach, low Z near table', x: 0.5, y: 0, z: 0.15 },
    { label: 'ready pose (home target)', x: 0.4, y: 0, z: 0.35 },
  ];

  // Numerical IK is local — convergence can depend on the starting joint
  // configuration, not just the target (expected behavior for a gradient
  // -style solver: see solveIK's own doc comment on redundancy/singularities
  // in ik.ts). Each case below resets the robot to a neutral (all-zero)
  // pose first, so it independently tests "is this target reachable from a
  // neutral start" rather than "is this target reachable from wherever an
  // unrelated previous case happened to leave the arm" — the latter isn't
  // representative of the real app anyway, which always solves from either
  // the ready pose or a previous successful command's end pose, and rolls
  // back and rejects cleanly (armStore.ts) on the rare non-convergence,
  // rather than ever applying a bad partial solve.
  function resetToNeutral() {
    for (const name of IK_CHAIN) robot.joints[name]?.setJointValue(0);
    robot.updateMatrixWorld(true);
  }

  for (const c of SYNTHETIC_CASES) {
    it(`${c.label} (${c.x}, ${c.y}, ${c.z}) passes the workspace-bounds gate`, () => {
      expect(checkWorkspaceBounds(c).ok).toBe(true);
    });

    it(`${c.label} (${c.x}, ${c.y}, ${c.z}) converges via solveIK`, () => {
      resetToNeutral();
      const target = new THREE.Vector3(c.x, c.y, c.z);
      const result = solveIK(robot, target);
      expect(result.success).toBe(true);
      expect(result.finalError).toBeLessThanOrEqual(0.0005 + 1e-9); // IK's own convergence tolerance
    });
  }

  it('minRadius/maxRadius sanity bounds are internally consistent', () => {
    expect(WORKSPACE_BOUNDS.minRadius).toBeLessThan(WORKSPACE_BOUNDS.maxRadius);
  });

  it('rejects an obviously unreachable target before ever calling the solver', () => {
    expect(checkWorkspaceBounds({ x: 5, y: 0, z: 0 }).ok).toBe(false);
  });

  it('rejects a target below the workspace floor', () => {
    expect(checkWorkspaceBounds({ x: 0.3, y: 0, z: -1 }).ok).toBe(false);
  });
});
