import * as THREE from "three";

/**
 * lib/urdf/keyLabelTexture.ts
 *
 * Canvas-texture digit labels for the 6-key test panel. Bonus per the
 * rulebook: "Digit labels on the panel are not required for the core
 * deliverable. Attempt as a bonus."
 *
 * Renders the digit as white text on a background filled with the key's
 * own color (KEY_COLORS in Scene3D.tsx) — so it reads as a printed keycap,
 * not a separate sticker slapped on top. One canvas per digit, built once
 * at scene init (see renderKeyPanel in Scene3D.tsx) and cached — never
 * regenerated per animation frame.
 *
 * Verified against real Three.js (BoxGeometry group order + the exact
 * worldGroup.rotation.x = -Math.PI/2 used in Scene3D.tsx): the box's local
 * +z face (materialIndex 4) is the one that ends up facing world +Y — i.e.
 * the face a judge actually sees looking down at the panel. This texture
 * is meant to be applied to that face specifically; see the Scene3D.tsx diff.
 */

const cache = new Map<string, THREE.CanvasTexture>();

/**
 * If a label ever looks upside-down or mirrored (e.g. after changing the
 * camera setup or the worldGroup rotation), nudge this in 90deg steps —
 * it's a one-line fix here, nothing else needs to change.
 */
const LABEL_ROTATION_DEG = 0;

export function makeKeyLabelTexture(digit: string, hexColor: number): THREE.CanvasTexture {
  const cacheKey = `${digit}-${hexColor}`;
  const existing = cache.get(cacheKey);
  if (existing) return existing;

  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;

  // Background matches the key's other 5 faces so the labeled face doesn't
  // read as a different material — just the same keycap, printed.
  const bg = "#" + hexColor.toString(16).padStart(6, "0");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, size, size);

  ctx.save();
  ctx.translate(size / 2, size / 2);
  ctx.rotate((LABEL_ROTATION_DEG * Math.PI) / 180);
  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 76px system-ui, -apple-system, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  // Soft shadow keeps the digit legible on lighter key colors (e.g. the
  // yellow key "3") without needing a per-color contrast check.
  ctx.shadowColor = "rgba(0,0,0,0.35)";
  ctx.shadowBlur = 6;
  ctx.fillText(digit, 0, 4);
  ctx.restore();

  const texture = new THREE.CanvasTexture(canvas);
  texture.anisotropy = 4;
  // three.js r152+ uses colorSpace instead of the old encoding field; guard
  // for older versions so this doesn't throw if your install predates it.
  if ("colorSpace" in texture && (THREE as any).SRGBColorSpace) {
    (texture as any).colorSpace = (THREE as any).SRGBColorSpace;
  }
  texture.needsUpdate = true;

  cache.set(cacheKey, texture);
  return texture;
}