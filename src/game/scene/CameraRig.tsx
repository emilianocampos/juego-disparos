'use client';

import { useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { liveFallCameraTarget, useGameStore } from '@/game/store/useGameStore';
import { useSettingsStore } from '@/game/store/useSettingsStore';
import { getActiveRadiusForRound } from '@/game/math/arenaGeometry';
import { GAME_CONSTANTS } from '@/game/constants';

const targetPos = new THREE.Vector3();
const targetLook = new THREE.Vector3();
const currentLook = new THREE.Vector3();

/**
 * Angled top-down tactical camera OR First-Person POV camera (`povEnabled`).
 * - In POV mode (while local player is alive), locks to the player's visor eye level
 *   looking down their pistol & laser sight across the arena.
 * - When a player falls off the precipice, swoops over the edge and pitches downward
 *   following their tumbling ragdoll deep into the glowing abyss!
 * - During REVEAL (in top-down or if eliminated), zooms dramatically onto laser eliminations.
 */
export function CameraRig() {
  const { camera } = useThree();
  const revealAngleRef = useRef(0);
  const bobPhaseRef = useRef(0);
  const prevPlayerPosRef = useRef({ x: 0, z: 0 });
  const wasPovRef = useRef(false);
  const wasFallCamRef = useRef(false);

  useFrame((_, rawDelta) => {
    const state = useGameStore.getState();
    const povEnabled = useSettingsStore.getState().povEnabled;
    const dt = Math.min(rawDelta, 0.05) * (state.slowMoActive ? 0.38 : 1);

    if (state.cameraShake > 0) {
      state.decayCameraShake(rawDelta);
    }

    const me = state.players[state.localPlayerId];
    const activeRadius = getActiveRadiusForRound(state.roundNumber);
    const zoomScale = Math.max(0.38, activeRadius / GAME_CONSTANTS.ARENA_OUTER_RADIUS);

    const aliveCount = Object.values(state.players).filter((p) => p.alive).length;
    const fallElapsedMs = Date.now() - liveFallCameraTarget.startedAtMs;
    const shouldWatchFall =
      liveFallCameraTarget.active &&
      fallElapsedMs < 3800 &&
      (liveFallCameraTarget.userId === state.localPlayerId || aliveCount <= 1);

    const isFirstPerson = Boolean(
      povEnabled &&
        me &&
        me.alive &&
        !shouldWatchFall &&
        state.phase !== 'game_end'
    );

    // Smoothly adjust PerspectiveCamera FOV between POV (68°) and Top-Down (44°)
    if (camera instanceof THREE.PerspectiveCamera) {
      const desiredFov = isFirstPerson ? 68 : 44;
      if (Math.abs(camera.fov - desiredFov) > 0.05) {
        camera.fov = THREE.MathUtils.lerp(
          camera.fov,
          desiredFov,
          1 - Math.exp(-12 * rawDelta)
        );
        camera.updateProjectionMatrix();
      }
    }

    if (isFirstPerson && me) {
      const moved = Math.hypot(
        me.x - prevPlayerPosRef.current.x,
        me.z - prevPlayerPosRef.current.z
      );
      prevPlayerPosRef.current.x = me.x;
      prevPlayerPosRef.current.z = me.z;

      if (moved > 0.003 && !me.locked) {
        bobPhaseRef.current += rawDelta * 13;
      }
      const bobY = moved > 0.003 && !me.locked ? Math.sin(bobPhaseRef.current) * 0.025 : 0;

      const charScale = GAME_CONSTANTS.CHARACTER_SCALE;
      const cosA = Math.cos(me.angle);
      const sinA = Math.sin(me.angle);
      const eyeX = me.x + cosA * 0.16 * charScale;
      const eyeY = 1.32 * charScale + bobY;
      const eyeZ = me.z + sinA * 0.16 * charScale;

      targetPos.set(eyeX, eyeY, eyeZ);
      targetLook.set(me.x + cosA * 12, 0.94 * charScale + bobY * 0.5, me.z + sinA * 12);

      if (!wasPovRef.current) {
        camera.position.copy(targetPos);
        currentLook.copy(targetLook);
        wasPovRef.current = true;
      } else {
        camera.position.copy(targetPos);
        currentLook.lerp(targetLook, 1 - Math.exp(-38 * rawDelta));
      }

      if (state.cameraShake > 0.01) {
        const s = state.cameraShake * 0.08;
        camera.position.x += (Math.random() - 0.5) * s;
        camera.position.y += (Math.random() - 0.5) * s;
      }

      camera.lookAt(currentLook);
      return;
    }

    wasPovRef.current = false;
    let lerpSpeed = 5.5;

    if (shouldWatchFall) {
      // Top-down steep chasm chase camera: hovers directly above the open chasm looking STEEPLY DOWN
      // onto the falling character with the bright molten lava lake filling the background (zero wall occlusion!)
      const fx = liveFallCameraTarget.x;
      const fy = liveFallCameraTarget.y;
      const fz = liveFallCameraTarget.z;
      const rFall = Math.hypot(fx, fz);
      const radialAngle = Math.atan2(fz, fx);

      // Keep camera safely inside the open chasm (well inside the 19.8m outer wall and outside the intact floor lip)
      const safeOuterMax = 17.6;
      const minChasmR = Math.min(safeOuterMax, activeRadius + 1.15);
      const camR = Math.min(safeOuterMax, Math.max(minChasmR, rFall * 0.94));
      const camAngle = radialAngle + 0.16;
      const camY = Math.max(GAME_CONSTANTS.LAVA_SURFACE_Y + 9.5, fy + 10.5);

      targetPos.set(
        Math.cos(camAngle) * camR,
        camY,
        Math.sin(camAngle) * camR
      );
      targetLook.set(fx, fy, fz);

      if (!wasFallCamRef.current) {
        // Snap immediately above the falling player on frame 1 so the camera never sweeps through outer walls
        camera.position.set(
          Math.cos(camAngle) * camR,
          fy + 12.5,
          Math.sin(camAngle) * camR
        );
        currentLook.copy(targetLook);
        wasFallCamRef.current = true;
      } else {
        camera.position.lerp(targetPos, 1 - Math.exp(-22 * rawDelta));
        currentLook.copy(targetLook);
      }

      if (state.cameraShake > 0.01) {
        const s = state.cameraShake * 0.35;
        camera.position.x += (Math.random() - 0.5) * s;
        camera.position.y += (Math.random() - 0.5) * s;
      }

      camera.lookAt(currentLook);
      return;
    }

    wasFallCamRef.current = false;

    if (state.phase === 'reveal') {
      revealAngleRef.current += dt * 0.75;
      const latestElim =
        state.eliminations.length > 0
          ? state.eliminations[state.eliminations.length - 1]
          : null;
      const isFreshElim =
        latestElim && Date.now() - latestElim.createdAtMs < 3500;

      if (isFreshElim && latestElim) {
        // Cinematic zoom-in onto the character dying!
        const closeR = 7.4;
        const closeY = 6.0;
        targetPos.set(
          latestElim.x + Math.sin(revealAngleRef.current) * closeR,
          closeY,
          latestElim.z + Math.cos(revealAngleRef.current) * closeR
        );
        targetLook.set(latestElim.x, 0.85, latestElim.z);
      } else {
        const orbitR = 25 * zoomScale + 5.5;
        const orbitY = 22 * zoomScale + 4.8;
        targetPos.set(
          Math.sin(revealAngleRef.current) * orbitR,
          orbitY,
          Math.cos(revealAngleRef.current) * orbitR
        );
        targetLook.set(0, 0.5, 0);
      }
    } else {
      revealAngleRef.current = 0;
      const me = state.players[state.localPlayerId];
      const focusX = me && me.alive ? me.x * 0.34 : 0;
      const focusZ = me && me.alive ? me.z * 0.34 : 0;

      targetPos.set(
        focusX,
        27 * zoomScale + 5.5,
        focusZ + 24 * zoomScale + 4.8
      );
      targetLook.set(focusX * 0.68, 0, focusZ * 0.68);
    }

    camera.position.lerp(targetPos, 1 - Math.exp(-lerpSpeed * rawDelta));
    currentLook.lerp(targetLook, 1 - Math.exp(-(lerpSpeed + 2) * rawDelta));

    if (state.cameraShake > 0.01) {
      const s = state.cameraShake * 0.45;
      camera.position.x += (Math.random() - 0.5) * s;
      camera.position.y += (Math.random() - 0.5) * s;
    }

    camera.lookAt(currentLook);
  });

  return null;
}
