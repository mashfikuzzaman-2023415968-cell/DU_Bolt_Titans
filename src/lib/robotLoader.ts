import URDFLoader from 'urdf-loader';
import type { URDFRobot } from 'urdf-loader';
import { LoadingManager } from 'three';
import type { KeyPanelConfig } from './types';

const URDF_PATH = '/robot/6_dof_arm.urdf';
const KEY_CONFIG_PATH = '/robot/key.config.json';

export function loadRobot(): Promise<URDFRobot> {
  return new Promise((resolve, reject) => {
    const manager = new LoadingManager();
    const loader = new URDFLoader(manager);
    loader.load(
      URDF_PATH,
      (robot) => resolve(robot),
      undefined,
      (err) => reject(err instanceof Error ? err : new Error(String(err))),
    );
  });
}

export async function loadKeyPanelConfig(): Promise<KeyPanelConfig> {
  const res = await fetch(KEY_CONFIG_PATH);
  if (!res.ok) {
    throw new Error(`Failed to load key.config.json: ${res.status} ${res.statusText}`);
  }
  return res.json();
}
