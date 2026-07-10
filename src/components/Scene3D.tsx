import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { loadRobot, loadKeyPanelConfig } from '../lib/robotLoader';
import { useArmStore } from '../store/armStore';
import type { KeyPanelConfig } from '../lib/types';
import { makeKeyLabelTexture } from '../lib/keyLabelTexture';

const KEY_COLORS: Record<string, number> = {
  '1': 0xef4444,
  '2': 0xf59e0b,
  '3': 0xeab308,
  '4': 0x22c55e,
  '5': 0x3b82f6,
  '6': 0xa855f7,
};

// Digit label printed directly on the key's own top face (ported from a
// teammate's — raisa's — branch, rebuilt on top of this scene's own
// coordinate setup) rather than a separate floating sprite: reads as a
// printed keycap instead of a sticker hovering above the box.
//
// BoxGeometry's material groups are ordered [+x, -x, +y, -y, +z, -z]. This
// scene never rotates a parent group to convert URDF's Z-up into
// Three.js's Y-up (unlike a worldGroup-rotation approach) — camera.up is
// set directly to (0,0,1) instead, so the box's local axes already equal
// world axes with no transform in between. That makes local +z
// (materialIndex 4) the same as world +Z, which is "up" in this scene's
// own convention and the face the elevated camera actually looks down
// onto — confirmed against a render, not just assumed from the geometry.
function buildKeyPanel(scene: THREE.Scene, cfg: KeyPanelConfig) {
  const group = new THREE.Group();
  group.name = 'key-panel';
  for (const [key, pos] of Object.entries(cfg.keys)) {
    const geom = new THREE.BoxGeometry(0.026, 0.026, 0.012);
    const color = KEY_COLORS[key] ?? 0x999999;
    const plain = new THREE.MeshStandardMaterial({ color });
    const labeled = new THREE.MeshStandardMaterial({ map: makeKeyLabelTexture(key, color) });
    const materials = [plain, plain, plain, plain, labeled, plain]; // +x -x +y -y +z(top) -z

    const mesh = new THREE.Mesh(geom, materials);
    mesh.position.set(pos.x, pos.y, pos.z);
    mesh.name = `key-${key}`;
    group.add(mesh);
  }
  scene.add(group);
}

export default function Scene3D() {
  const containerRef = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    let disposed = false;

    const scene = new THREE.Scene();

    const camera = new THREE.PerspectiveCamera(45, 1, 0.01, 20);
    camera.up.set(0, 0, 1); // scene is Z-up (matches URDF / key.config.json base_link frame)
    camera.position.set(1.1, -1.3, 1.0);
    camera.lookAt(0, 0, 0.35);

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    container.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 0, 0.35);
    controls.enableDamping = true;

    scene.add(new THREE.AmbientLight(0xffffff, 0.55));
    const key = new THREE.DirectionalLight(0xffffff, 1.0);
    key.position.set(1.5, -1, 2);
    scene.add(key);
    const fill = new THREE.DirectionalLight(0x88aaff, 0.35);
    fill.position.set(-1.5, 1, 0.5);
    scene.add(fill);

    // Background/grid follow the app's light/dark theme (ThemeToggle sets
    // data-theme on <html>; the OS-level scheme is the fallback) — read the
    // same CSS custom properties the rest of the UI uses, rather than a
    // second hardcoded color pair that could drift out of sync with them.
    let grid: THREE.GridHelper | null = null;

    function readCssColor(varName: string): THREE.Color {
      const raw = getComputedStyle(document.documentElement).getPropertyValue(varName).trim();
      const match = raw.match(/(\d+)[,\s]+(\d+)[,\s]+(\d+)/);
      if (!match) return new THREE.Color(0x11151c);
      const [, r, g, b] = match;
      return new THREE.Color(Number(r) / 255, Number(g) / 255, Number(b) / 255);
    }

    function applyTheme() {
      scene.background = readCssColor('--color-bg');
      if (grid) {
        scene.remove(grid);
        grid.dispose();
      }
      const gridColor = readCssColor('--color-hairline');
      grid = new THREE.GridHelper(2, 20, gridColor, gridColor);
      grid.rotation.x = Math.PI / 2; // GridHelper defaults to the XZ plane; rotate into XY (our floor)
      scene.add(grid);
    }

    applyTheme();
    const themeObserver = new MutationObserver(applyTheme);
    themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
    mediaQuery.addEventListener('change', applyTheme);

    const axes = new THREE.AxesHelper(0.2);
    scene.add(axes);

    function resize() {
      if (!container) return;
      const w = container.clientWidth;
      const h = container.clientHeight;
      renderer.setSize(w, h);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    }
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(container);

    let raf = 0;
    function tick() {
      controls.update();
      renderer.render(scene, camera);
      raf = requestAnimationFrame(tick);
    }
    tick();

    (async () => {
      try {
        const [robot, keyPanel] = await Promise.all([loadRobot(), loadKeyPanelConfig()]);
        if (disposed) return;
        scene.add(robot);
        buildKeyPanel(scene, keyPanel);
        useArmStore.getState().init(robot, keyPanel);
        setStatus('ready');
      } catch (e) {
        console.error(e);
        setError(e instanceof Error ? e.message : String(e));
        setStatus('error');
      }
    })();

    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      ro.disconnect();
      themeObserver.disconnect();
      mediaQuery.removeEventListener('change', applyTheme);
      controls.dispose();
      renderer.dispose();
      container.removeChild(renderer.domElement);
    };
  }, []);

  return (
    <div className="relative h-full w-full" ref={containerRef}>
      {status === 'loading' && (
        <div className="absolute inset-0 flex items-center justify-center bg-bg/70 text-sm text-muted">
          Loading arm model…
        </div>
      )}
      {status === 'error' && (
        <div className="absolute inset-0 flex items-center justify-center bg-bg/70 text-sm text-danger">
          Failed to load: {error}
        </div>
      )}
    </div>
  );
}
