'use client';

import { useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { useGameStore } from '@/game/store/useGameStore';
import { getActiveRadiusForRound } from '@/game/math/arenaGeometry';

const targetPos = new THREE.Vector3();
const targetLook = new THREE.Vector3();

/**
 * Angled top-down tactical camera that follows the arena scale.
 * During REVEAL, if someone was hit, zooms dramatically onto the dying character
 * so you watch the stagger + ragdoll collapse in slow motion.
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
    const zoomScale = Math.max(0.55, activeRadius / 12);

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
        const closeR = 6.2;
        const closeY = 5.2;
        targetPos.set(
          latestElim.x + Math.sin(revealAngleRef.current) * closeR,
          closeY,
          latestElim.z + Math.cos(revealAngleRef.current) * closeR
        );
        targetLook.set(latestElim.x, 0.85, latestElim.z);
      } else {
        const orbitR = 13.5 * zoomScale + 4;
        const orbitY = 12.5 * zoomScale + 3;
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
      const focusX = me && me.alive ? me.x * 0.22 : 0;
      const focusZ = me && me.alive ? me.z * 0.22 : 0;

      targetPos.set(
        focusX,
        16.5 * zoomScale + 4.5,
        focusZ + 14.5 * zoomScale + 3.5
      );
      targetLook.set(focusX * 0.5, 0, focusZ * 0.5);
    }

    camera.position.lerp(targetPos, 1 - Math.exp(-5.5 * rawDelta));

    if (state.cameraShake > 0.01) {
      const s = state.cameraShake * 0.45;
      camera.position.x += (Math.random() - 0.5) * s;
      camera.position.y += (Math.random() - 0.5) * s;
    }

    camera.lookAt(targetLook);
  });

  return null;
}
