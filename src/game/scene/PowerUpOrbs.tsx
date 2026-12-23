'use client';

import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import * as THREE from 'three';
import {
  POWERUP_CATALOG,
  type ArenaPowerUp,
} from '@/game/powerups/powerUpTypes';
import type { GamePhase } from '@/game/store/useGameStore';

interface PowerUpOrbsProps {
  powerUps: ArenaPowerUp[];
  phase: GamePhase;
  collectedIds: Set<string>;
}

function FloatingOrb({
  item,
  index,
  phase,
  isCollected,
}: {
  item: ArenaPowerUp;
  index: number;
  phase: GamePhase;
  isCollected: boolean;
}) {
  const floatGroupRef = useRef<THREE.Group>(null);
  const outerRingRef = useRef<THREE.Mesh>(null);
  const floorRingRef = useRef<THREE.Mesh>(null);
  const meta = POWERUP_CATALOG[item.type];

  const spawnProgressRef = useRef(0);

  useFrame((state, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const t = state.clock.elapsedTime + index * 1.35;

    if (phase === 'hide' || phase === 'reveal') {
      spawnProgressRef.current = Math.min(1, spawnProgressRef.current + dt * 4.2);
    } else {
      spawnProgressRef.current = 0;
    }

    const popScale = spawnProgressRef.current;

    if (floatGroupRef.current) {
      const bobY = 1.05 + Math.sin(t * 2.8) * 0.24;
      floatGroupRef.current.position.y = isCollected ? bobY + 0.45 : bobY;
      floatGroupRef.current.rotation.y += dt * (isCollected ? 7.5 : 1.9);
      floatGroupRef.current.rotation.z = Math.sin(t * 1.7) * 0.18;
      const pulse = (isCollected ? 1.45 : 1 + Math.sin(t * 4.2) * 0.08) * popScale;
      floatGroupRef.current.scale.setScalar(Math.max(0.001, pulse));
    }

    if (outerRingRef.current) {
      outerRingRef.current.rotation.x += dt * 2.4;
      outerRingRef.current.rotation.y -= dt * 1.6;
    }

    if (floorRingRef.current) {
      const s = (1 + Math.sin(t * 3.8) * 0.08) * popScale;
      floorRingRef.current.scale.set(Math.max(0.001, s), Math.max(0.001, s), 1);
    }
  });

  // Power-ups stay completely hidden during SHOW and only appear in the shooting phase (HIDE -> REVEAL)
  if (phase !== 'hide' && phase !== 'reveal') return null;

  return (
    <group position={[item.x, 0, item.z]}>
      {/* Ground target holo-ring showing exact laser hit radius */}
      <mesh
        ref={floorRingRef}
        position={[0, 0.04, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
      >
        <ringGeometry args={[item.radius * 0.8, item.radius, 28]} />
        <meshBasicMaterial
          color={meta.color}
          transparent
          opacity={isCollected ? 0.95 : 0.48}
          toneMapped={false}
          depthWrite={false}
        />
      </mesh>

      {/* Subtle vertical holo-beam pillar */}
      <mesh position={[0, 0.55, 0]}>
        <cylinderGeometry args={[0.14, 0.45, 1.05, 12, 1, true]} />
        <meshBasicMaterial
          color={meta.color}
          transparent
          opacity={isCollected ? 0.42 : 0.14}
          toneMapped={false}
          depthWrite={false}
          side={THREE.DoubleSide}
        />
      </mesh>

      {/* Floating & Rotating 3D Power-Up Core */}
      <group ref={floatGroupRef} position={[0, 1.05, 0]}>
        {/* Orbiting energy ring */}
        <mesh ref={outerRingRef}>
          <torusGeometry args={[0.56, 0.045, 8, 24]} />
          <meshBasicMaterial color={meta.color} toneMapped={false} />
        </mesh>

        {/* Distinct 3D geometry per power-up type */}
        {item.type === 'shield' && (
          <mesh>
            <icosahedronGeometry args={[0.38, 1]} />
            <meshStandardMaterial
              color="#0ea5e9"
              emissive={meta.color}
              emissiveIntensity={1.6}
              wireframe={false}
              roughness={0.15}
              metalness={0.3}
              toneMapped={false}
            />
          </mesh>
        )}

        {item.type === 'double_laser' && (
          <group>
            <mesh position={[-0.14, 0, 0]} rotation={[0, 0, 0.25]}>
              <octahedronGeometry args={[0.28, 0]} />
              <meshBasicMaterial color={meta.color} toneMapped={false} />
            </mesh>
            <mesh position={[0.14, 0, 0]} rotation={[0, 0, -0.25]}>
              <octahedronGeometry args={[0.28, 0]} />
              <meshBasicMaterial color="#ffffff" toneMapped={false} />
            </mesh>
          </group>
        )}

        {item.type === 'ricochet' && (
          <mesh rotation={[Math.PI / 4, 0, Math.PI / 4]}>
            <octahedronGeometry args={[0.4, 0]} />
            <meshStandardMaterial
              color="#10b981"
              emissive={meta.color}
              emissiveIntensity={1.7}
              roughness={0.1}
              metalness={0.8}
              toneMapped={false}
            />
          </mesh>
        )}

        {item.type === 'radar' && (
          <group>
            <mesh>
              <sphereGeometry args={[0.24, 12, 12]} />
              <meshBasicMaterial color={meta.color} toneMapped={false} />
            </mesh>
            <mesh rotation={[Math.PI / 2, 0, 0]}>
              <ringGeometry args={[0.3, 0.44, 20]} />
              <meshBasicMaterial
                color="#fef08a"
                side={THREE.DoubleSide}
                toneMapped={false}
              />
            </mesh>
          </group>
        )}

        {item.type === 'overcharge' && (
          <mesh>
            <dodecahedronGeometry args={[0.38, 0]} />
            <meshStandardMaterial
              color="#c084fc"
              emissive={meta.color}
              emissiveIntensity={2.0}
              toneMapped={false}
            />
          </mesh>
        )}
      </group>

      {/* Floating Holo Label ("Disparale para obtenerlo") */}
      <Html position={[0, 2.05, 0]} center distanceFactor={24} style={{ pointerEvents: 'none' }}>
        <div
          className="whitespace-nowrap rounded-lg border px-2 py-0.5 text-[10px] font-black tracking-wider shadow-lg"
          style={{
            borderColor: meta.color,
            backgroundColor: isCollected ? 'rgba(16, 185, 129, 0.92)' : 'rgba(6, 11, 25, 0.86)',
            color: '#ffffff',
          }}
        >
          {meta.icon} {isCollected ? `¡${meta.shortLabel} ACTIVADO!` : meta.shortLabel}
        </div>
      </Html>
    </group>
  );
}

export function PowerUpOrbs({
  powerUps,
  phase,
  collectedIds,
}: PowerUpOrbsProps) {
  if (powerUps.length === 0) return null;

  return (
    <group name="floating-powerup-orbs">
      {powerUps.map((item, idx) => (
        <FloatingOrb
          key={item.id}
          item={item}
          index={idx}
          phase={phase}
          isCollected={collectedIds.has(item.id)}
        />
      ))}
    </group>
  );
}
