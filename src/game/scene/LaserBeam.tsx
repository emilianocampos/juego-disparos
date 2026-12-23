'use client';

import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { GAME_CONSTANTS } from '@/game/constants';

interface LaserBeamProps {
  color: string;
  firing?: boolean;
  opacity?: number;
  lengthOverride?: number;
  thicknessMultiplier?: number;
  originOffset?: [number, number, number];
}

/**
 * Animated emissive laser sight / beam extending forward along +X.
 * Supports custom length (for ricochet wall bounces) and thickness (for Overcharge Mega-Laser).
 */
export function LaserBeam({
  color,
  firing = false,
  opacity = 0.85,
  lengthOverride,
  thicknessMultiplier = 1,
  originOffset = [0.62, 0.85, 0],
}: LaserBeamProps) {
  const coreRef = useRef<THREE.Mesh>(null);
  const glowRef = useRef<THREE.Mesh>(null);
  const flashLightRef = useRef<THREE.PointLight>(null);
  const muzzleRef = useRef<THREE.Mesh>(null);
  const fireAgeRef = useRef(0);
  const wasFiringRef = useRef(false);

  const length = lengthOverride ?? GAME_CONSTANTS.LASER_LENGTH;

  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);

    if (firing && !wasFiringRef.current) {
      fireAgeRef.current = 0;
    }
    wasFiringRef.current = firing;

    if (firing) {
      fireAgeRef.current += dt;
      const t = fireAgeRef.current;

      // Fast beam extension (0 -> 1 in 60ms) + dramatic burst thickness decay
      const extend = Math.min(1, t / 0.06);
      const burst = 1 + 2.4 * Math.exp(-t * 9);
      const shimmer = 1 + Math.sin(t * 55) * 0.12;

      if (coreRef.current) {
        coreRef.current.scale.set(burst * shimmer, extend, burst * shimmer);
        coreRef.current.position.x = (length * extend) / 2;
      }
      if (glowRef.current) {
        glowRef.current.scale.set(burst * 1.15, extend, burst * 1.15);
        glowRef.current.position.x = (length * extend) / 2;
      }
      if (muzzleRef.current) {
        const mScale = Math.max(0.01, 2.2 * Math.exp(-t * 11));
        muzzleRef.current.visible = t < 0.35;
        muzzleRef.current.scale.setScalar(mScale);
        muzzleRef.current.rotation.x += dt * 18;
      }
      if (flashLightRef.current) {
        flashLightRef.current.intensity = Math.max(0, 22 * Math.exp(-t * 12));
      }
    } else {
      if (coreRef.current) {
        coreRef.current.scale.set(1, 1, 1);
        coreRef.current.position.x = length / 2;
      }
      if (glowRef.current) {
        glowRef.current.scale.set(1, 1, 1);
        glowRef.current.position.x = length / 2;
      }
      if (muzzleRef.current) {
        muzzleRef.current.visible = false;
      }
      if (flashLightRef.current) {
        flashLightRef.current.intensity = 0;
      }
    }
  });

  const coreRadius = (firing ? 0.07 : 0.026) * thicknessMultiplier;
  const glowRadius = (firing ? 0.2 : 0.075) * thicknessMultiplier;

  return (
    <group position={originOffset}>
      {/* Muzzle flash star burst + dynamic point light */}
      <mesh ref={muzzleRef} position={[0.04, 0, 0]} visible={false}>
        <octahedronGeometry args={[0.24, 0]} />
        <meshBasicMaterial color="#ffffff" toneMapped={false} />
      </mesh>
      <pointLight
        ref={flashLightRef}
        position={[0.15, 0, 0]}
        color={color}
        intensity={0}
        distance={9}
      />

      {/* Bright inner beam */}
      <mesh ref={coreRef} position={[length / 2, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[coreRadius, coreRadius, length, 8]} />
        <meshBasicMaterial
          color={firing ? '#ffffff' : color}
          transparent
          opacity={opacity}
          toneMapped={false}
        />
      </mesh>

      {/* Colored neon glow sheath */}
      <mesh ref={glowRef} position={[length / 2, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[glowRadius, glowRadius, length, 10]} />
        <meshBasicMaterial
          color={color}
          transparent
          opacity={firing ? 0.65 : 0.24}
          toneMapped={false}
          depthWrite={false}
        />
      </mesh>
    </group>
  );
}
