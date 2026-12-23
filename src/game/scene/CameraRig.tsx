'use client';

import { useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { liveFallCameraTarget, useGameStore } from '@/game/store/useGameStore';
import { getActiveRadiusForRound } from '@/game/math/arenaGeometry';
import { GAME_CONSTANTS } from '@/game/constants';

const targetPos = new THREE.Vector3();
const targetLook = new THREE.Vector3();
const currentLook = new THREE.Vector3();

/**
 * Angled top-down tactical camera that scales with the x2 larger arena.
 * - When a player falls off the precipice, swoops over the edge and pitches downward
 *   following their tumbling ragdoll deep into the glowing abyss!
 * - During REVEAL, zooms dramatically onto laser eliminations in slow motion.
 */
export function CameraRig() {
  const { camera } = useThree();
  const revealAngleRef = useRef(0);

  useFrame((_, rawDelta) => {
    const state = useGameStore.getState();
    const dt = Math.min(rawDelta, 0.05) * (state.slowMoActive ? 0.38 : 1);

    if (state.cameraShake > 0) {
      state.decayCameraShake(rawDelta);
    }

    const activeRadius = getActiveRadiusForRound(state.roundNumber);
    const zoomScale = Math.max(0.38, activeRadius / GAME_CONSTANTS.ARENA_OUTER_RADIUS);

    const aliveCount = Object.values(state.players).filter((p) => p.alive).length;
    const fallElapsedMs = Date.now() - liveFallCameraTarget.startedAtMs;
    const shouldWatchFall =
      liveFallCameraTarget.active &&
      fallElapsedMs < 3800 &&
      (liveFallCameraTarget.userId === state.localPlayerId || aliveCount <= 1);

    let lerpSpeed = 5.5;

    if (shouldWatchFall) {
      // Cinematic Abyss Fall Camera: peer over the chasm rim and plunge down following the ragdoll!
      lerpSpeed = 8.5;
      const fx = liveFallCameraTarget.x;
      const fy = liveFallCameraTarget.y;
      const fz = liveFallCameraTarget.z;
      const radialAngle = Math.atan2(fz, fx);
      // Position camera slightly inward & offset laterally above the falling character looking steep down
      const camOffsetR = 7.5;
      const sideAngle = radialAngle + 0.48;
      targetPos.set(
        fx - Math.cos(sideAngle) * camOffsetR,
        Math.max(-36, fy + 11.5),
        fz - Math.sin(sideAngle) * camOffsetR
      );
      targetLook.set(fx, fy - 1.2, fz);
    } else if (state.phase === 'reveal') {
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
