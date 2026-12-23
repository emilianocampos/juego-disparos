'use client';

import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import * as THREE from 'three';
import { LaserBeam } from '@/game/scene/LaserBeam';
import { GAME_CONSTANTS } from '@/game/constants';
import {
  computeOctagonRayBounce,
  DOUBLE_LASER_SPREAD_RAD,
} from '@/game/math/raycast';
import { POWERUP_CATALOG } from '@/game/powerups/powerUpTypes';
import type { ArenaPlayer, GamePhase, GhostPose } from '@/game/store/useGameStore';

interface PlayerAvatarProps {
  player: ArenaPlayer;
  isLocal: boolean;
  phase: GamePhase;
  ghost?: GhostPose;
  localHasRadar?: boolean;
  shieldWasBroken?: boolean;
}

export function PlayerAvatar({
  player,
  isLocal,
  phase,
  ghost,
  localHasRadar = false,
  shieldWasBroken = false,
}: PlayerAvatarProps) {
  const leftLegRef = useRef<THREE.Group>(null);
  const rightLegRef = useRef<THREE.Group>(null);
  const upperBodyRef = useRef<THREE.Group>(null);
  const pistolRef = useRef<THREE.Group>(null);
  const lockRingRef = useRef<THREE.Mesh>(null);
  const shieldDomeRef = useRef<THREE.Mesh>(null);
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
    if (shieldDomeRef.current) {
      shieldDomeRef.current.rotation.y += dt * 1.4;
      shieldDomeRef.current.rotation.x += dt * 0.6;
    }
  });

  const ricochetData =
    showLaser && player.activeBuff === 'ricochet'
      ? computeOctagonRayBounce(
          { x: player.x, z: player.z },
          player.angle,
          GAME_CONSTANTS.ARENA_OUTER_RADIUS
        )
      : null;

  const activeBuffMeta = player.activeBuff ? POWERUP_CATALOG[player.activeBuff] : null;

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
            <mesh position={[0.04, -0.49, 0]}>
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
            <mesh position={[0.04, -0.49, 0]}>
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
              <mesh position={[0.2, -0.05, -0.06]} rotation={[0, 0.25, 0]}>
                <boxGeometry args={[0.42, 0.13, 0.13]} />
                <meshStandardMaterial color="#111827" roughness={0.4} metalness={0.4} />
              </mesh>
              {/* Right hand gripping pistol handle */}
              <mesh position={[0.42, -0.08, -0.14]}>
                <boxGeometry args={[0.12, 0.12, 0.12]} />
                <meshStandardMaterial color="#1f2937" roughness={0.5} metalness={0.3} />
              </mesh>
            </group>

            {/* LEFT ARM + SUPPORT HAND (tactical two-hand pistol grip) */}
            <group position={[0.08, 1.0, -0.25]}>
              <mesh position={[0.2, -0.06, 0.16]} rotation={[0, -0.45, 0]}>
                <boxGeometry args={[0.44, 0.13, 0.13]} />
                <meshStandardMaterial color="#111827" roughness={0.4} metalness={0.4} />
              </mesh>
              {/* Left support hand */}
              <mesh position={[0.39, -0.08, 0.31]}>
                <boxGeometry args={[0.11, 0.11, 0.11]} />
                <meshStandardMaterial color="#1f2937" roughness={0.5} metalness={0.3} />
              </mesh>
            </group>

            {/* SCI-FI LASER PISTOL (animated kickback + muzzle rise) */}
            <group ref={pistolRef} position={[0.52, 0.92, 0.08]}>
              {/* Pistol grip */}
              <mesh position={[-0.04, -0.1, 0]} rotation={[0, 0, -0.2]}>
                <boxGeometry args={[0.1, 0.18, 0.07]} />
                <meshStandardMaterial color="#0f172a" roughness={0.5} metalness={0.7} />
              </mesh>
              {/* Pistol slide / barrel */}
              <mesh position={[0.1, 0.01, 0]}>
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

          {/* Active Energy Shield Forcefield Dome */}
          {player.hasShield && (
            <group position={[0, 0.88, 0]}>
              <mesh ref={shieldDomeRef}>
                <icosahedronGeometry args={[0.92, 1]} />
                <meshBasicMaterial
                  color="#38bdf8"
                  wireframe
                  transparent
                  opacity={0.42}
                  toneMapped={false}
                />
              </mesh>
              <mesh>
                <sphereGeometry args={[0.88, 16, 16]} />
                <meshBasicMaterial
                  color="#0ea5e9"
                  transparent
                  opacity={0.14}
                  toneMapped={false}
                  depthWrite={false}
                />
              </mesh>
            </group>
          )}

          {/* Shield broken alert during REVEAL */}
          {phase === 'reveal' && shieldWasBroken && (
            <Html position={[0, 2.55, 0]} center style={{ pointerEvents: 'none' }}>
              <div className="animate-bounce whitespace-nowrap rounded-lg border border-cyan-300 bg-sky-600/95 px-2.5 py-0.5 text-[11px] font-black tracking-wider text-white shadow-[0_0_20px_rgba(56,189,248,0.85)]">
                🛡️ ¡ESCUDO SALVÓ SU VIDA!
              </div>
            </Html>
          )}

          {/* Laser beam(s) originating from pistol muzzle */}
          {showLaser && (
            <group position={[0.2, 0.08, 0.08]}>
              {player.activeBuff === 'double_laser' ? (
                <>
                  <group rotation={[0, DOUBLE_LASER_SPREAD_RAD, 0]}>
                    <LaserBeam
                      color={player.color}
                      firing={phase === 'reveal'}
                      opacity={phase === 'reveal' ? 1 : 0.78}
                    />
                  </group>
                  <group rotation={[0, -DOUBLE_LASER_SPREAD_RAD, 0]}>
                    <LaserBeam
                      color={player.color}
                      firing={phase === 'reveal'}
                      opacity={phase === 'reveal' ? 1 : 0.78}
                    />
                  </group>
                </>
              ) : player.activeBuff === 'ricochet' && ricochetData ? (
                <LaserBeam
                  color="#10b981"
                  firing={phase === 'reveal'}
                  opacity={phase === 'reveal' ? 1 : 0.85}
                  lengthOverride={Math.max(1, ricochetData.firstLegLength - 0.75)}
                />
              ) : player.activeBuff === 'overcharge' ? (
                <LaserBeam
                  color="#c084fc"
                  firing={phase === 'reveal'}
                  opacity={phase === 'reveal' ? 1 : 0.88}
                  thicknessMultiplier={2.35}
                />
              ) : (
                <LaserBeam
                  color={player.color}
                  firing={phase === 'reveal'}
                  opacity={phase === 'reveal' ? 1 : 0.78}
                />
              )}
            </group>
          )}

          {/* Compact floating name tag + active buff icon */}
          <Html position={[0, 1.92, 0]} center distanceFactor={22} style={{ pointerEvents: 'none' }}>
            <div className="whitespace-nowrap rounded-md border border-white/15 bg-slate-950/80 px-2 py-0.5 text-[10px] font-bold text-white shadow">
              {player.hasShield && <span className="mr-1">🛡️</span>}
              {activeBuffMeta && <span className="mr-1">{activeBuffMeta.icon}</span>}
              {player.username}
              {player.locked && phase === 'hide' && (
                <span className="ml-1 text-amber-300">LOCK</span>
              )}
            </div>
          </Html>
        </group>
      )}

      {/* World-space reflected bounce beam when Ricochet buff is active */}
      {showLaser && player.activeBuff === 'ricochet' && ricochetData && (
        <group
          position={[ricochetData.hitX, 0.93, ricochetData.hitZ]}
          rotation={[0, -ricochetData.reflectedAngle, 0]}
        >
          <mesh>
            <sphereGeometry args={[0.24, 10, 10]} />
            <meshBasicMaterial color="#34d399" toneMapped={false} />
          </mesh>
          <LaserBeam
            color="#10b981"
            firing={phase === 'reveal'}
            opacity={phase === 'reveal' ? 1 : 0.78}
            originOffset={[0, 0, 0]}
          />
        </group>
      )}

      {/* Thermal Radar Live Ping during HIDE (when local player holds Radar buff!) */}
      {!isLocal && player.alive && phase === 'hide' && localHasRadar && (
        <group position={[player.x, 0.06, player.z]}>
          <mesh rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[0.45, 0.78, 24]} />
            <meshBasicMaterial
              color="#facc15"
              transparent
              opacity={0.75}
              toneMapped={false}
              depthWrite={false}
            />
          </mesh>
          <Html position={[0, 1.35, 0]} center distanceFactor={24} style={{ pointerEvents: 'none' }}>
            <div className="animate-pulse whitespace-nowrap rounded-md border border-amber-400/80 bg-amber-500/25 px-1.5 py-0.5 text-[9px] font-black text-amber-200">
              📡 {player.username}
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
