import URDFLoader, { URDFRobot } from "urdf-loader";
import { LoadingManager } from "three";

/**
 * Loads public/6_dof_arm.urdf into a URDFRobot (a THREE.Object3D subtree
 * matching the URDF's link/joint hierarchy). The file uses only inline
 * primitive geometry (cylinder/sphere) — no external mesh assets — so no
 * custom mesh loader callback is required.
 */
export function loadRobot(url: string): Promise<URDFRobot> {
  const manager = new LoadingManager();
  const loader = new URDFLoader(manager);
  return loader.loadAsync(url);
}

export interface KeyConfig {
  frame: string;
  units: string;
  approach_axis: string;
  keys: Record<string, { x: number; y: number; z: number }>;
}

export async function loadKeyConfig(url: string): Promise<KeyConfig> {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Failed to load key config from ${url}: ${res.status}`);
  }
  return res.json();
}
