'use client';

import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import * as THREE from 'three';
import { LaserBeam } from '@/game/scene/LaserBeam';
import type { ArenaPlayer, GamePhase, GhostPose } from '@/game/store/useGameStore';

interface PlayerAvatarProps {
  player: ArenaPlayer;
  isLocal: boolean;
  phase: GamePhase;
  ghost?: GhostPose;
}

export function PlayerAvatar({ player, isLocal, phase, ghost }: PlayerAvatarProps) {
  const leftLegRef = useRef<THREE.Group>(null);
  const rightLegRef = useRef<THREE.Group>(null);
  const upperBodyRef = useRef<THREE.Group>(null);
  const pistolRef = useRef<THREE.Group>(null);
  const lockRingRef = useRef<THREE.Mesh>(null);
  const prevPosRef = useRef({ x: player.x, z: player.z });
  const walkPhaseRef = useRef(0);
  const recoilRef = useRef(0);
  const lockPulseRef = useRef(0);
  const prevPhaseRef = useRef<GamePhase>(phase);
  const prevLockedRef = useRef<boolean>(player.locked);

  const showRealPlayer = player.alive && (phase !== 'hide' || isLocal);
  const showGhost = !isLocal && player.alive && phase === 'hide' && Boolean(ghost);
  const showLaser =
    showRealPlayer &&
    (phase === 'show' || phase === 'reveal' || (phase === 'hide' && isLocal));

  // Procedural leg stride, lock-in pulse, and pistol kickback recoil animation
  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const moved = Math.hypot(player.x - prevPosRef.current.x, player.z - prevPosRef.current.z);
    prevPosRef.current.x = player.x;
    prevPosRef.current.z = player.z;

    if (moved > 0.004 && !player.locked) {
      walkPhaseRef.current += dt * 14;
    } else {
      walkPhaseRef.current *= Math.max(0, 1 - dt * 10);
    }

    const swing = moved > 0.004 && !player.locked ? Math.sin(walkPhaseRef.current) * 0.55 : 0;
    if (leftLegRef.current) leftLegRef.current.rotation.z = swing;
    if (rightLegRef.current) rightLegRef.current.rotation.z = -swing;

    // Trigger lock-in kick & expanding pulse when shot gets locked
    if (player.locked && !prevLockedRef.current) {
      recoilRef.current = Math.max(recoilRef.current, 0.55);
      lockPulseRef.current = 1;
    }
    prevLockedRef.current = player.locked;

    // Trigger strong firing recoil when entering REVEAL
    if (phase === 'reveal' && prevPhaseRef.current !== 'reveal') {
      recoilRef.current = 1.0;
    }
    prevPhaseRef.current = phase;

    // Elastic spring decay for recoil
    if (recoilRef.current > 0.001) {
      recoilRef.current = Math.max(0, recoilRef.current - dt * 4.5);
    }
    const r = recoilRef.current;

    if (upperBodyRef.current) {
      upperBodyRef.current.rotation.z = r * 0.22; // lean back on shot
      upperBodyRef.current.position.x = -r * 0.1;
    }
    if (pistolRef.current) {
      pistolRef.current.position.x = 0.52 - r * 0.14; // slide kickback
      pistolRef.current.rotation.z = r * 0.38; // muzzle rise
    }

    // Expanding confirmation ring on lock
    if (lockRingRef.current) {
      if (lockPulseRef.current > 0.01) {
        lockPulseRef.current = Math.max(0, lockPulseRef.current - dt * 2.6);
        const s = 1 + (1 - lockPulseRef.current) * 2.2;
        lockRingRef.current.visible = true;
        lockRingRef.current.scale.set(s, s, 1);
        const mat = lockRingRef.current.material as THREE.MeshBasicMaterial;
        mat.opacity = lockPulseRef.current * 0.85;
      } else {
        lockRingRef.current.visible = false;
      }
    }
  });

  return (
    <>
      {showRealPlayer && (
        <group position={[player.x, 0, player.z]} rotation={[0, -player.angle, 0]}>
          {/* Ground selection / lock ring */}
          <mesh position={[0, 0.03, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[0.52, 0.66, 24]} />
            <meshBasicMaterial
              color={player.locked ? '#facc15' : player.color}
              transparent
              opacity={player.locked ? 0.95 : 0.6}
              toneMapped={false}
            />
          </mesh>

          {/* Expanding lock confirmation ring */}
          <mesh ref={lockRingRef} position={[0, 0.05, 0]} rotation={[-Math.PI / 2, 0, 0]} visible={false}>
            <ringGeometry args={[0.55, 0.72, 24]} />
            <meshBasicMaterial color="#facc15" transparent opacity={0} toneMapped={false} depthWrite={false} />
          </mesh>

          {/* LEFT LEG (hip pivot at y=0.58) */}
          <group ref={leftLegRef} position={[0, 0.58, -0.14]}>
            <mesh position={[0, -0.22, 0]} castShadow>
              <boxGeometry args={[0.18, 0.44, 0.16]} />
              <meshStandardMaterial color="#111827" roughness={0.42} metalness={0.35} />
            </mesh>
            {/* Boot */}
            <mesh position={[0.04, -0.49, 0]} castShadow>
              <boxGeometry args={[0.24, 0.14, 0.17]} />
              <meshStandardMaterial color="#090d16" roughness={0.5} metalness={0.5} />
            </mesh>
          </group>

          {/* RIGHT LEG (hip pivot at y=0.58) */}
          <group ref={rightLegRef} position={[0, 0.58, 0.14]}>
            <mesh position={[0, -0.22, 0]} castShadow>
              <boxGeometry args={[0.18, 0.44, 0.16]} />
              <meshStandardMaterial color="#111827" roughness={0.42} metalness={0.35} />
            </mesh>
            {/* Boot */}
            <mesh position={[0.04, -0.49, 0]} castShadow>
              <boxGeometry args={[0.24, 0.14, 0.17]} />
              <meshStandardMaterial color="#090d16" roughness={0.5} metalness={0.5} />
            </mesh>
          </group>

          {/* UPPER BODY GROUP (tilts back on pistol recoil) */}
          <group ref={upperBodyRef}>
            {/* TORSO / BLACK ARMOR */}
            <mesh position={[0, 0.86, 0]} castShadow>
              <boxGeometry args={[0.34, 0.52, 0.44]} />
              <meshStandardMaterial color="#0f172a" roughness={0.36} metalness={0.45} />
            </mesh>
            {/* Glowing chest trim */}
            <mesh position={[0.18, 0.9, 0]}>
              <boxGeometry args={[0.03, 0.18, 0.24]} />
              <meshStandardMaterial
                color={player.color}
                emissive={player.color}
                emissiveIntensity={1.4}
                toneMapped={false}
              />
            </mesh>

            {/* HEAD + VISOR */}
            <group position={[0, 1.3, 0]}>
              <mesh castShadow>
                <boxGeometry args={[0.3, 0.3, 0.3]} />
                <meshStandardMaterial color="#111827" roughness={0.34} metalness={0.42} />
              </mesh>
              <mesh position={[0.15, 0.02, 0]}>
                <boxGeometry args={[0.04, 0.11, 0.24]} />
                <meshStandardMaterial
                  color={player.color}
                  emissive={player.color}
                  emissiveIntensity={1.9}
                  toneMapped={false}
                />
              </mesh>
            </group>

            {/* RIGHT ARM + HAND (extending forward to hold pistol) */}
            <group position={[0.08, 1.0, 0.25]}>
              {/* Upper & forearm */}
              <mesh position={[0.2, -0.05, -0.06]} rotation={[0, 0.25, 0]} castShadow>
                <boxGeometry args={[0.42, 0.13, 0.13]} />
                <meshStandardMaterial color="#111827" roughness={0.4} metalness={0.4} />
              </mesh>
              {/* Right hand gripping pistol handle */}
              <mesh position={[0.42, -0.08, -0.14]} castShadow>
                <boxGeometry args={[0.12, 0.12, 0.12]} />
                <meshStandardMaterial color="#1f2937" roughness={0.5} metalness={0.3} />
              </mesh>
            </group>

            {/* LEFT ARM + SUPPORT HAND (tactical two-hand pistol grip) */}
            <group position={[0.08, 1.0, -0.25]}>
              <mesh position={[0.2, -0.06, 0.16]} rotation={[0, -0.45, 0]} castShadow>
                <boxGeometry args={[0.44, 0.13, 0.13]} />
                <meshStandardMaterial color="#111827" roughness={0.4} metalness={0.4} />
              </mesh>
              {/* Left support hand */}
              <mesh position={[0.39, -0.08, 0.31]} castShadow>
                <boxGeometry args={[0.11, 0.11, 0.11]} />
                <meshStandardMaterial color="#1f2937" roughness={0.5} metalness={0.3} />
              </mesh>
            </group>

            {/* SCI-FI LASER PISTOL (animated kickback + muzzle rise) */}
            <group ref={pistolRef} position={[0.52, 0.92, 0.08]}>
              {/* Pistol grip */}
              <mesh position={[-0.04, -0.1, 0]} rotation={[0, 0, -0.2]} castShadow>
                <boxGeometry args={[0.1, 0.18, 0.07]} />
                <meshStandardMaterial color="#0f172a" roughness={0.5} metalness={0.7} />
              </mesh>
              {/* Pistol slide / barrel */}
              <mesh position={[0.1, 0.01, 0]} castShadow>
                <boxGeometry args={[0.38, 0.11, 0.08]} />
                <meshStandardMaterial color="#1e293b" roughness={0.3} metalness={0.85} />
              </mesh>
              {/* Glowing energy rail on top of slide */}
              <mesh position={[0.1, 0.07, 0]}>
                <boxGeometry args={[0.3, 0.025, 0.04]} />
                <meshBasicMaterial color={player.color} toneMapped={false} />
              </mesh>
              {/* Muzzle emitter */}
              <mesh position={[0.3, 0.01, 0]}>
                <sphereGeometry args={[0.055, 8, 8]} />
                <meshBasicMaterial color={player.color} toneMapped={false} />
              </mesh>
            </group>
          </group>

          {/* Laser beam originating from pistol muzzle */}
          {showLaser && (
            <group position={[0.2, 0.08, 0.08]}>
              <LaserBeam
                color={player.color}
                firing={phase === 'reveal'}
                opacity={phase === 'reveal' ? 1 : 0.78}
              />
            </group>
          )}

          {/* Compact floating name tag */}
          <Html position={[0, 1.92, 0]} center distanceFactor={16} style={{ pointerEvents: 'none' }}>
            <div className="whitespace-nowrap rounded-md border border-white/15 bg-slate-950/80 px-2 py-0.5 text-[10px] font-bold text-white shadow">
              {player.username}
              {player.locked && phase === 'hide' && (
                <span className="ml-1 text-amber-300">LOCK</span>
              )}
            </div>
          </Html>
        </group>
      )}

      {/* Faint holographic humanoid ghost of rival's last-seen position during HIDE */}
      {showGhost && ghost && (
        <group position={[ghost.x, 0, ghost.z]} rotation={[0, -ghost.angle, 0]}>
          {/* Legs */}
          <mesh position={[0, 0.34, -0.14]}>
            <boxGeometry args={[0.16, 0.56, 0.14]} />
            <meshBasicMaterial color={player.color} transparent opacity={0.18} wireframe depthWrite={false} />
          </mesh>
          <mesh position={[0, 0.34, 0.14]}>
            <boxGeometry args={[0.16, 0.56, 0.14]} />
            <meshBasicMaterial color={player.color} transparent opacity={0.18} wireframe depthWrite={false} />
          </mesh>
          {/* Torso */}
          <mesh position={[0, 0.86, 0]}>
            <boxGeometry args={[0.34, 0.52, 0.44]} />
            <meshBasicMaterial color={player.color} transparent opacity={0.22} wireframe depthWrite={false} />
          </mesh>
          {/* Head */}
          <mesh position={[0, 1.3, 0]}>
            <boxGeometry args={[0.28, 0.28, 0.28]} />
            <meshBasicMaterial color={player.color} transparent opacity={0.22} wireframe depthWrite={false} />
          </mesh>
          {/* Ground ring */}
          <mesh position={[0, 0.03, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[0.45, 0.56, 20]} />
            <meshBasicMaterial color={player.color} transparent opacity={0.28} depthWrite={false} />
          </mesh>
        </group>
      )}
    </>
  );
}
