'use client';

import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { LaserBeam } from '@/game/scene/LaserBeam';
import {
  CharacterLegMesh,
  CharacterUpperBodyMesh,
} from '@/game/scene/SkinModels';
import { WorldBadgeSprite } from '@/game/scene/WorldBadgeSprite';
import { GAME_CONSTANTS } from '@/game/constants';
import {
  computeOctagonRayBounce,
  DOUBLE_LASER_SPREAD_RAD,
} from '@/game/math/raycast';
import { POWERUP_CATALOG } from '@/game/powerups/powerUpTypes';
import { DEFAULT_HAT_ID, DEFAULT_SKIN_ID } from '@/game/shop/shopCatalog';
import type { ArenaPlayer, GamePhase, GhostPose } from '@/game/store/useGameStore';

interface PlayerAvatarProps {
  player: ArenaPlayer;
  isLocal: boolean;
  isFirstPerson?: boolean;
  phase: GamePhase;
  ghost?: GhostPose;
  localHasRadar?: boolean;
  shieldWasBroken?: boolean;
}

export function PlayerAvatar({
  player,
  isLocal,
  isFirstPerson = false,
  phase,
  ghost,
  localHasRadar = false,
  shieldWasBroken = false,
}: PlayerAvatarProps) {
  const rootGroupRef = useRef<THREE.Group>(null);
  const leftLegRef = useRef<THREE.Group>(null);
  const rightLegRef = useRef<THREE.Group>(null);
  const upperBodyRef = useRef<THREE.Group>(null);
  const pistolRef = useRef<THREE.Group>(null);
  const lockRingRef = useRef<THREE.Mesh>(null);
  const shieldDomeRef = useRef<THREE.Mesh>(null);
  const smoothPoseRef = useRef({
    x: player.x,
    z: player.z,
    angle: player.angle,
  });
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

  // Smooth 60fps remote pose interpolation during VISIBLE + procedural leg stride & pistol recoil
  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const sp = smoothPoseRef.current;
    const distGap = Math.hypot(player.x - sp.x, player.z - sp.z);

    if (isLocal || phase !== 'show' || distGap > 5.0) {
      sp.x = player.x;
      sp.z = player.z;
      sp.angle = player.angle;
    } else {
      const alpha = 1 - Math.exp(-18 * dt);
      sp.x += (player.x - sp.x) * alpha;
      sp.z += (player.z - sp.z) * alpha;
      let da = (player.angle - sp.angle + Math.PI) % (Math.PI * 2);
      if (da < 0) da += Math.PI * 2;
      da -= Math.PI;
      sp.angle += da * alpha;
    }

    if (rootGroupRef.current) {
      rootGroupRef.current.position.set(sp.x, 0, sp.z);
      rootGroupRef.current.rotation.set(0, -sp.angle, 0);
    }

    const moved = Math.hypot(sp.x - prevPosRef.current.x, sp.z - prevPosRef.current.z);
    prevPosRef.current.x = sp.x;
    prevPosRef.current.z = sp.z;
    const moveSpeed = dt > 1e-5 ? moved / dt : 0;

    if (moveSpeed > 0.25 && !player.locked) {
      walkPhaseRef.current += dt * 14;
    } else {
      walkPhaseRef.current *= Math.max(0, 1 - dt * 10);
    }

    const swing =
      moveSpeed > 0.25 && !player.locked ? Math.sin(walkPhaseRef.current) * 0.55 : 0;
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

  const charScale = GAME_CONSTANTS.CHARACTER_SCALE;
  const skinId = player.skinId || DEFAULT_SKIN_ID;
  const hatId = player.hatId || DEFAULT_HAT_ID;
  const hasTallHat = hatId !== 'hat_none';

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
        <group
          ref={(node) => {
            rootGroupRef.current = node;
            if (node) {
              node.position.set(smoothPoseRef.current.x, 0, smoothPoseRef.current.z);
              node.rotation.set(0, -smoothPoseRef.current.angle, 0);
            }
          }}
        >
          {/* Ground selection / lock ring */}
          <mesh position={[0, 0.03, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[0.62, 0.78, 24]} />
            <meshBasicMaterial
              color={player.locked ? '#facc15' : player.color}
              transparent
              opacity={player.locked ? 0.95 : 0.6}
              toneMapped={false}
            />
          </mesh>

          {/* Expanding lock confirmation ring */}
          <mesh
            ref={lockRingRef}
            position={[0, 0.05, 0]}
            rotation={[-Math.PI / 2, 0, 0]}
            visible={false}
          >
            <ringGeometry args={[0.65, 0.85, 24]} />
            <meshBasicMaterial
              color="#facc15"
              transparent
              opacity={0}
              toneMapped={false}
              depthWrite={false}
            />
          </mesh>

          {/* Scaled-Up Character Visual Body (1.26x larger robots & human skins + hats!) */}
          <group scale={charScale}>
            {/* LEFT LEG (hip pivot at y=0.58) */}
            <group ref={leftLegRef} position={[0, 0.58, -0.14]}>
              <CharacterLegMesh skinId={skinId} side="left" />
            </group>

            {/* RIGHT LEG (hip pivot at y=0.58) */}
            <group ref={rightLegRef} position={[0, 0.58, 0.14]}>
              <CharacterLegMesh skinId={skinId} side="right" />
            </group>

            {/* UPPER BODY + HEAD + HAT + ARMS */}
            <group ref={upperBodyRef}>
              <CharacterUpperBodyMesh
                skinId={skinId}
                hatId={hatId}
                playerColor={player.color}
                hideHeadAndTorso={isFirstPerson}
              />

              {/* SCI-FI LASER PISTOL (animated kickback + muzzle rise) */}
              <group ref={pistolRef} position={[0.52, 0.92, 0.08]}>
                <mesh position={[-0.04, -0.1, 0]} rotation={[0, 0, -0.2]}>
                  <boxGeometry args={[0.1, 0.18, 0.07]} />
                  <meshStandardMaterial color="#0f172a" roughness={0.5} metalness={0.7} />
                </mesh>
                <mesh position={[0.1, 0.01, 0]}>
                  <boxGeometry args={[0.38, 0.11, 0.08]} />
                  <meshStandardMaterial color="#1e293b" roughness={0.3} metalness={0.85} />
                </mesh>
                <mesh position={[0.1, 0.07, 0]}>
                  <boxGeometry args={[0.3, 0.025, 0.04]} />
                  <meshBasicMaterial color={player.color} toneMapped={false} />
                </mesh>
                <mesh position={[0.3, 0.01, 0]}>
                  <sphereGeometry args={[0.055, 8, 8]} />
                  <meshBasicMaterial color={player.color} toneMapped={false} />
                </mesh>
              </group>
            </group>

            {/* Active Energy Shield Forcefield Dome */}
            {player.hasShield && (
              <group position={[0, 0.9, 0]}>
                <mesh ref={shieldDomeRef}>
                  <icosahedronGeometry args={[0.96, 1]} />
                  <meshBasicMaterial
                    color="#38bdf8"
                    wireframe
                    transparent
                    opacity={0.42}
                    toneMapped={false}
                  />
                </mesh>
                <mesh>
                  <sphereGeometry args={[0.92, 16, 16]} />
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
          </group>

          {/* Laser beam(s) originating from scaled pistol muzzle (unscaled length in world units) */}
          {showLaser && (
            <group
              position={[
                0.2 * charScale,
                (0.93 - 0.85) * charScale + (charScale - 1) * 0.85,
                0.08 * charScale,
              ]}
            >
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
                  lengthOverride={Math.max(1, ricochetData.firstLegLength - 0.95)}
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

          {/* Shield broken alert during REVEAL */}
          {phase === 'reveal' && shieldWasBroken && (
            <WorldBadgeSprite
              position={[0, 3.05, 0]}
              text="🛡️ ¡ESCUDO SALVÓ SU VIDA!"
              bgColor="rgba(2, 132, 199, 0.94)"
              borderColor="#67e8f9"
              scale={1.08}
            />
          )}

          {/* Compact floating name tag + active buff icon (hidden on self in POV) */}
          {!isFirstPerson && (
            <WorldBadgeSprite
              position={[0, hasTallHat ? 2.65 : 2.38, 0]}
              text={`${player.hasShield ? '🛡️ ' : ''}${activeBuffMeta ? `${activeBuffMeta.icon} ` : ''}${player.username}${player.locked && phase === 'hide' ? ' · FIJADO' : ''}`}
              borderColor={
                player.locked && phase === 'hide'
                  ? 'rgba(250, 204, 21, 0.7)'
                  : 'rgba(255, 255, 255, 0.25)'
              }
              textColor={player.locked && phase === 'hide' ? '#fef08a' : '#ffffff'}
              scale={0.98}
            />
          )}
        </group>
      )}

      {/* World-space reflected bounce beam when Ricochet buff is active */}
      {showLaser && player.activeBuff === 'ricochet' && ricochetData && (
        <group
          position={[ricochetData.hitX, 0.93 * charScale, ricochetData.hitZ]}
          rotation={[0, -ricochetData.reflectedAngle, 0]}
        >
          <mesh>
            <sphereGeometry args={[0.26, 10, 10]} />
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
            <ringGeometry args={[0.52, 0.88, 24]} />
            <meshBasicMaterial
              color="#facc15"
              transparent
              opacity={0.75}
              toneMapped={false}
              depthWrite={false}
            />
          </mesh>
          <WorldBadgeSprite
            position={[0, 1.65, 0]}
            text={`📡 ${player.username}`}
            bgColor="rgba(120, 53, 15, 0.85)"
            borderColor="#facc15"
            textColor="#fef08a"
            scale={0.95}
          />
        </group>
      )}

      {/* Faint holographic humanoid ghost of rival's last-seen position during HIDE */}
      {showGhost && ghost && (
        <group
          position={[ghost.x, 0, ghost.z]}
          rotation={[0, -ghost.angle, 0]}
          scale={charScale}
        >
          <mesh position={[0, 0.34, -0.14]}>
            <boxGeometry args={[0.16, 0.56, 0.14]} />
            <meshBasicMaterial
              color={player.color}
              transparent
              opacity={0.18}
              wireframe
              depthWrite={false}
            />
          </mesh>
          <mesh position={[0, 0.34, 0.14]}>
            <boxGeometry args={[0.16, 0.56, 0.14]} />
            <meshBasicMaterial
              color={player.color}
              transparent
              opacity={0.18}
              wireframe
              depthWrite={false}
            />
          </mesh>
          <mesh position={[0, 0.86, 0]}>
            <boxGeometry args={[0.34, 0.52, 0.44]} />
            <meshBasicMaterial
              color={player.color}
              transparent
              opacity={0.22}
              wireframe
              depthWrite={false}
            />
          </mesh>
          <mesh position={[0, 1.3, 0]}>
            <boxGeometry args={[0.28, 0.28, 0.28]} />
            <meshBasicMaterial
              color={player.color}
              transparent
              opacity={0.22}
              wireframe
              depthWrite={false}
            />
          </mesh>
          <mesh position={[0, 0.03, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[0.48, 0.6, 20]} />
            <meshBasicMaterial
              color={player.color}
              transparent
              opacity={0.28}
              depthWrite={false}
            />
          </mesh>
        </group>
      )}
    </>
  );
}
