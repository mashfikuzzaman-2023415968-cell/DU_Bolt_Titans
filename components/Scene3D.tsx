"use client";

import { useEffect, useRef } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { URDFRobot } from "urdf-loader";
import { loadRobot, loadKeyConfig, KeyConfig } from "@/lib/urdf/loadRobot";
import { JOINT_NAMES } from "@/lib/urdf/jointNames";
import { HOME_ANGLES } from "@/lib/urdf/homePose";
import { useRobotStore } from "@/lib/state/robotStore";
import { registerRobot } from "@/lib/state/robotRegistry";
import { getEndEffectorPosition } from "@/lib/kinematics/forwardKinematics";
import { getJointLimits } from "@/lib/kinematics/jointLimits";

const KEY_COLORS: Record<string, number> = {
  "1": 0xef4444,
  "2": 0xf97316,
  "3": 0xeab308,
  "4": 0x22c55e,
  "5": 0x3b82f6,
  "6": 0xa855f7,
};

/**
 * Phase 1 — "See the Arm".
 * Loads the provided URDF, renders it alongside the 6-key test panel from
 * key.config.json, and streams live joint angles / end-effector pose into
 * the shared robotStore every animation frame. This component owns the only
 * THREE.js render loop in the app — control components (Phase 2+) only ever
 * write into the robot's joints via the command bus; they never touch the
 * renderer directly.
 */
export default function Scene3D() {
  const mountRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    let disposed = false;
    let frameId = 0;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0b0f14);

    const camera = new THREE.PerspectiveCamera(
      50,
      mount.clientWidth / mount.clientHeight,
      0.01,
      50,
    );
    camera.position.set(1.1, 0.9, 1.1);

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(window.devicePixelRatio);
    renderer.setSize(mount.clientWidth, mount.clientHeight);
    mount.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0.3, 0.2, 0);
    controls.enableDamping = true;

    // Lighting
    scene.add(new THREE.AmbientLight(0xffffff, 0.6));
    const dirLight = new THREE.DirectionalLight(0xffffff, 1.2);
    dirLight.position.set(1.5, 2, 1.5);
    scene.add(dirLight);

    // Ground grid — helps convey scale/orientation to a judge at a glance.
    const grid = new THREE.GridHelper(2, 20, 0x2a2f36, 0x1a1e24);
    scene.add(grid);
    scene.add(new THREE.AxesHelper(0.2));

    // URDF is authored Z-up (base_link sits at z=0 growing +Z); three.js is
    // Y-up by convention. Rotate one parent group -90deg about X so the
    // robot AND the key panel (same base_link frame) both convert together
    // — this keeps their relative coordinates exactly as given in
    // key.config.json while presenting correctly to an OrbitControls camera.
    const worldGroup = new THREE.Group();
    worldGroup.rotation.x = -Math.PI / 2;
    scene.add(worldGroup);

    let robot: URDFRobot | null = null;

    async function init() {
      const [loadedRobot, keyConfig] = await Promise.all([
        loadRobot("/6_dof_arm.urdf"),
        loadKeyConfig("/key.config.json"),
      ]);
      if (disposed) return;

      robot = loadedRobot;
      robot.rotation.set(0, 0, 0);
      worldGroup.add(robot);

      // Default "home" pose (see lib/urdf/homePose.ts for why) — shared with
      // the "resetHome" command so the two can never drift apart.
      for (const [name, angle] of Object.entries(HOME_ANGLES)) {
        robot.setJointValue(name, angle as number);
      }

      // Per-joint (lower, upper) bounds, read once from the URDF — powers
      // the dashboard's joint-limit proximity bars.
      useRobotStore.getState().setJointLimits(getJointLimits(robot));

      renderKeyPanel(worldGroup, keyConfig);
      registerRobot(robot, keyConfig);

      animate();
    }

    function renderKeyPanel(parent: THREE.Object3D, config: KeyConfig) {
      const boxSize = 0.03;
      Object.entries(config.keys).forEach(([id, pos]) => {
        const geometry = new THREE.BoxGeometry(boxSize, boxSize, 0.01);
        const material = new THREE.MeshStandardMaterial({
          color: KEY_COLORS[id] ?? 0xffffff,
        });
        const mesh = new THREE.Mesh(geometry, material);
        mesh.position.set(pos.x, pos.y, pos.z);
        mesh.name = `key-${id}`;
        parent.add(mesh);
      });
    }

    const setJointAngles = useRobotStore.getState().setJointAngles;
    const setEndEffectorPosition = useRobotStore.getState().setEndEffectorPosition;

    function readLiveStateIntoStore() {
      if (!robot) return;

      const angles: Partial<Record<(typeof JOINT_NAMES)[number], number>> = {};
      for (const name of JOINT_NAMES) {
        const joint = robot.joints[name];
        if (joint) {
          // URDFJoint.angle is the current scalar joint value in radians.
          angles[name] = joint.angle as number;
        }
      }
      setJointAngles(angles);

      // Shared helper (also used by the IK solver / command bus) — reads the
      // stylus_tip frame and expresses it in the robot's own root (base_link)
      // frame, so the dashboard always matches key.config.json's convention
      // regardless of the purely cosmetic worldGroup display rotation.
      const pos = getEndEffectorPosition(robot);
      setEndEffectorPosition({ x: pos.x, y: pos.y, z: pos.z });
    }

    function animate() {
      if (disposed) return;
      frameId = requestAnimationFrame(animate);
      controls.update();
      readLiveStateIntoStore();
      renderer.render(scene, camera);
    }

    function handleResize() {
      if (!mount) return;
      camera.aspect = mount.clientWidth / mount.clientHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(mount.clientWidth, mount.clientHeight);
    }

    window.addEventListener("resize", handleResize);
    init();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      window.removeEventListener("resize", handleResize);
      controls.dispose();
      renderer.dispose();
      if (mount.contains(renderer.domElement)) {
        mount.removeChild(renderer.domElement);
      }
    };
  }, []);

  return <div ref={mountRef} className="h-full w-full" />;
}
