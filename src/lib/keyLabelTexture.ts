import * as THREE from 'three';

/**
 * Canvas-texture digit labels for the 6-key test panel. Bonus per the
 * rulebook: "Digit labels on the panel are not required for the core
 * deliverable. Attempt as a bonus." Ported from a teammate's (raisa's)
 * branch — studied and adapted rather than copied verbatim, since her
 * scene uses a worldGroup rotation to convert URDF's Z-up into Three.js's
 * Y-up convention, while this scene stays natively Z-up (camera.up set
 * directly) with no such rotation; see Scene3D.tsx for the face-index
 * verification specific to this setup.
 *
 * Renders the digit as white text on a background filled with the key's
 * own color — so it reads as a printed keycap, not a sticker slapped on
 * top. One canvas per digit, built once at scene init and cached — never
 * regenerated per animation frame.
 */

const cache = new Map<string, THREE.CanvasTexture>();

export function makeKeyLabelTexture(digit: string, hexColor: number): THREE.CanvasTexture {
  const cacheKey = `${digit}-${hexColor}`;
  const existing = cache.get(cacheKey);
  if (existing) return existing;

  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  // Background matches the key's other 5 faces so the labeled face doesn't
  // read as a different material — just the same keycap, printed.
  const bg = '#' + hexColor.toString(16).padStart(6, '0');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, size, size);

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 76px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  // Soft shadow keeps the digit legible on lighter key colors (e.g. the
  // yellow key "3") without needing a per-color contrast check.
  ctx.shadowColor = 'rgba(0,0,0,0.35)';
  ctx.shadowBlur = 6;
  ctx.fillText(digit, size / 2, size / 2 + 4);

  const texture = new THREE.CanvasTexture(canvas);
  texture.anisotropy = 4;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;

  cache.set(cacheKey, texture);
  return texture;
}
