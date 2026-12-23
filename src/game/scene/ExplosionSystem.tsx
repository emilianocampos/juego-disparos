'use client';

import { useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import * as THREE from 'three';
import {
  RigidBody,
  useSphericalJoint,
  type RapierRigidBody,
} from '@react-three/rapier';
import { createPrng, seededRange } from '@/game/math/prng';
import {
  liveFallCameraTarget,
  type EliminationEvent,
} from '@/game/store/useGameStore';

interface ExplosionSystemProps {
  eliminations: EliminationEvent[];
}

const dummy = new THREE.Object3D();

/**
 * Staged hit-reaction animation (0s -> 0.42s):
 * Shows the white character clearly getting struck by the laser,
 * glowing crimson/white, flinching & tilting backward before collapsing into the ragdoll.
 */
function DyingStaggerMesh({ color, elapsed }: { color: string; elapsed: number }) {
  const progress = Math.min(1, elapsed / 0.42);
  const tiltBack = progress * 0.65;
  const flash = 1.6 + Math.sin(elapsed * 45) * 0.8;

  return (
    <group position={[-progress * 0.25, 0, 0]} rotation={[0, 0, tiltBack]}>
      {/* Impact energy burst ring around chest */}
      <mesh position={[0, 0.92, 0]} rotation={[0, Math.PI / 2, 0]} scale={0.5 + progress * 1.8}>
        <ringGeometry args={[0.25, 0.42, 16]} />
        <meshBasicMaterial
          color="#ff2a6d"
          transparent
          opacity={1 - progress}
          toneMapped={false}
          side={THREE.DoubleSide}
        />
      </mesh>

      {/* Legs buckling */}
      <mesh position={[0, 0.34, -0.14]} rotation={[0, 0, -progress * 0.35]}>
        <boxGeometry args={[0.18, 0.48, 0.16]} />
        <meshStandardMaterial color="#111827" emissive="#ff2a6d" emissiveIntensity={flash * 0.35} />
      </mesh>
      <mesh position={[0, 0.34, 0.14]} rotation={[0, 0, -progress * 0.25]}>
        <boxGeometry args={[0.18, 0.48, 0.16]} />
        <meshStandardMaterial color="#111827" emissive="#ff2a6d" emissiveIntensity={flash * 0.35} />
      </mesh>

      {/* Torso flashing red from laser hit */}
      <mesh position={[0, 0.86, 0]}>
        <boxGeometry args={[0.34, 0.52, 0.44]} />
        <meshStandardMaterial
          color="#0f172a"
          emissive="#ff2a6d"
          emissiveIntensity={flash}
          toneMapped={false}
        />
      </mesh>

      {/* Head snapping back */}
      <group position={[-progress * 0.12, 1.32, 0]} rotation={[0, 0, progress * 0.5]}>
        <mesh>
          <boxGeometry args={[0.3, 0.3, 0.3]} />
          <meshStandardMaterial
            color="#111827"
            emissive="#ff2a6d"
            emissiveIntensity={flash * 0.7}
            toneMapped={false}
          />
        </mesh>
        <mesh position={[0.15, 0.02, 0]}>
          <boxGeometry args={[0.04, 0.11, 0.24]} />
          <meshStandardMaterial color={color} emissive="#ffffff" emissiveIntensity={2.5} toneMapped={false} />
        </mesh>
      </group>

      {/* Arms thrown up/out from impact */}
      <mesh position={[-0.08, 1.05, -0.34]} rotation={[0.8 + progress * 0.8, 0, progress * 0.6]}>
        <boxGeometry args={[0.13, 0.42, 0.13]} />
        <meshStandardMaterial color="#111827" emissive="#ff2a6d" emissiveIntensity={flash * 0.5} />
      </mesh>
      <mesh position={[-0.08, 1.05, 0.34]} rotation={[-0.8 - progress * 0.8, 0, progress * 0.6]}>
        <boxGeometry args={[0.13, 0.42, 0.13]} />
        <meshStandardMaterial color="#111827" emissive="#ff2a6d" emissiveIntensity={flash * 0.5} />
      </mesh>
    </group>
  );
}

/**
 * Multi-part articulated black physics ragdoll using Rapier spherical joints
 * (torso, head + visor, 2 arms, 2 legs) plus a flying dropped laser pistol.
 */
function PhysicsRagdoll({
  color,
  blastVel,
  pistolVel,
  isFall = false,
  onTorsoPosition,
}: {
  color: string;
  blastVel: [number, number, number];
  pistolVel: [number, number, number];
  isFall?: boolean;
  onTorsoPosition?: (lx: number, ly: number, lz: number) => void;
}) {
  const torsoRef = useRef<RapierRigidBody>(null!);
  const headRef = useRef<RapierRigidBody>(null!);
  const leftArmRef = useRef<RapierRigidBody>(null!);
  const rightArmRef = useRef<RapierRigidBody>(null!);
  const leftLegRef = useRef<RapierRigidBody>(null!);
  const rightLegRef = useRef<RapierRigidBody>(null!);
  const followLightRef = useRef<THREE.PointLight>(null);

  useFrame(() => {
    if (!torsoRef.current) return;
    const tr = torsoRef.current.translation();
    if (followLightRef.current) {
      followLightRef.current.position.set(tr.x, tr.y + 1.4, tr.z);
    }
    onTorsoPosition?.(tr.x, tr.y, tr.z);
  });

  useSphericalJoint(torsoRef, headRef, [
    [0, 0.28, 0],
    [0, -0.16, 0],
  ]);
  useSphericalJoint(torsoRef, leftArmRef, [
    [0, 0.18, -0.26],
    [0, 0.18, 0],
  ]);
  useSphericalJoint(torsoRef, rightArmRef, [
    [0, 0.18, 0.26],
    [0, 0.18, 0],
  ]);
  useSphericalJoint(torsoRef, leftLegRef, [
    [0, -0.28, -0.14],
    [0, 0.24, 0],
  ]);
  useSphericalJoint(torsoRef, rightLegRef, [
    [0, -0.28, 0.14],
    [0, 0.24, 0],
  ]);

  return (
    <group>
      {isFall && (
        <pointLight
          ref={followLightRef}
          position={[0, 2.2, 0]}
          color="#38bdf8"
          intensity={55}
          distance={22}
        />
      )}
      <RigidBody
        ref={torsoRef}
        type="dynamic"
        position={[-0.22, 0.88, 0]}
        linearVelocity={blastVel}
        angularVelocity={isFall ? [6.8, 3.6, -6.4] : [5.2, 3.2, -5.8]}
        restitution={0.35}
        friction={0.55}
        linearDamping={isFall ? 0.05 : 0.25}
      >
        <mesh castShadow>
          <boxGeometry args={[0.32, 0.5, 0.42]} />
          <meshStandardMaterial
            color="#0f172a"
            emissive={isFall ? color : '#000000'}
            emissiveIntensity={isFall ? 0.28 : 0}
            roughness={0.36}
            metalness={0.45}
          />
        </mesh>
        {isFall && (
          <Html position={[0, 1.35, 0]} center style={{ pointerEvents: 'none' }}>
            <div className="whitespace-nowrap rounded-lg border border-cyan-300/80 bg-rose-600/90 px-2.5 py-0.5 text-[11px] font-black tracking-wider text-white shadow-[0_0_20px_rgba(255,42,109,0.8)]">
              ¡CAYENDO AL VACÍO!
            </div>
          </Html>
        )}
      </RigidBody>

      <RigidBody
        ref={headRef}
        type="dynamic"
        position={[-0.32, 1.3, 0]}
        linearVelocity={[blastVel[0] * 1.15, blastVel[1] * 1.1, blastVel[2] * 1.15]}
        restitution={0.4}
        friction={0.5}
      >
        <mesh castShadow>
          <boxGeometry args={[0.28, 0.28, 0.28]} />
          <meshStandardMaterial color="#111827" roughness={0.35} metalness={0.42} />
        </mesh>
        <mesh position={[0.14, 0.02, 0]}>
          <boxGeometry args={[0.04, 0.1, 0.22]} />
          <meshStandardMaterial
            color={color}
            emissive="#ff2a6d"
            emissiveIntensity={1.2}
            toneMapped={false}
          />
        </mesh>
      </RigidBody>

      <RigidBody
        ref={leftArmRef}
        type="dynamic"
        position={[-0.22, 0.9, -0.3]}
        linearVelocity={blastVel}
        restitution={0.35}
        friction={0.5}
      >
        <mesh castShadow>
          <boxGeometry args={[0.13, 0.42, 0.13]} />
          <meshStandardMaterial color="#111827" roughness={0.4} metalness={0.4} />
        </mesh>
      </RigidBody>

      <RigidBody
        ref={rightArmRef}
        type="dynamic"
        position={[-0.22, 0.9, 0.3]}
        linearVelocity={blastVel}
        restitution={0.35}
        friction={0.5}
      >
        <mesh castShadow>
          <boxGeometry args={[0.13, 0.42, 0.13]} />
          <meshStandardMaterial color="#111827" roughness={0.4} metalness={0.4} />
        </mesh>
      </RigidBody>

      <RigidBody
        ref={leftLegRef}
        type="dynamic"
        position={[-0.18, 0.36, -0.14]}
        linearVelocity={[blastVel[0] * 0.8, blastVel[1] * 0.65, blastVel[2] * 0.8]}
        restitution={0.35}
        friction={0.55}
      >
        <mesh castShadow>
          <boxGeometry args={[0.16, 0.48, 0.15]} />
          <meshStandardMaterial color="#111827" roughness={0.42} metalness={0.35} />
        </mesh>
      </RigidBody>

      <RigidBody
        ref={rightLegRef}
        type="dynamic"
        position={[-0.18, 0.36, 0.14]}
        linearVelocity={[blastVel[0] * 0.8, blastVel[1] * 0.65, blastVel[2] * 0.8]}
        restitution={0.35}
        friction={0.55}
      >
        <mesh castShadow>
          <boxGeometry args={[0.16, 0.48, 0.15]} />
          <meshStandardMaterial color="#111827" roughness={0.42} metalness={0.35} />
        </mesh>
      </RigidBody>

      {/* Dropped laser pistol */}
      <RigidBody
        type="dynamic"
        position={[0.35, 0.95, 0.1]}
        linearVelocity={pistolVel}
        angularVelocity={[12, -9, 14]}
        restitution={0.55}
        friction={0.4}
      >
        <mesh castShadow>
          <boxGeometry args={[0.34, 0.11, 0.08]} />
          <meshStandardMaterial color="#1e293b" roughness={0.3} metalness={0.85} />
        </mesh>
      </RigidBody>
    </group>
  );
}

function SingleExplosion({ event }: { event: EliminationEvent }) {
  const lightRef = useRef<THREE.PointLight>(null);
  const waveRef = useRef<THREE.Mesh>(null);
  const sparksRef = useRef<THREE.InstancedMesh>(null);
  const [elapsed, setElapsed] = useState(0);
  const elapsedRef = useRef(0);
  const isFallEvent = event.cause === 'fall';
  const switchedToRagdollRef = useRef(isFallEvent);
  const [ragdollActive, setRagdollActive] = useState(isFallEvent);

  const { sparks, debris, blastVel, pistolVel, spawnPos } = useMemo(() => {
    const rng = createPrng(event.seed);

    const sparkData = Array.from({ length: 24 }, () => {
      const theta = rng() * Math.PI * 2;
      const speed = seededRange(rng, 4.5, 11.5);
      return {
        vx: Math.cos(theta) * speed,
        vy: seededRange(rng, 2.5, 8.5),
        vz: Math.sin(theta) * speed,
        scale: seededRange(rng, 0.08, 0.19),
      };
    });

    const debrisData = Array.from({ length: 6 }, (_, idx) => {
      const theta = (idx / 6) * Math.PI * 2 + seededRange(rng, -0.35, 0.35);
      const speed = seededRange(rng, 3.2, 7.2);
      return {
        id: idx,
        offset: [Math.cos(theta) * 0.25, 0.7 + seededRange(rng, 0, 0.4), Math.sin(theta) * 0.25] as [number, number, number],
        vel: [Math.cos(theta) * speed, seededRange(rng, 3.8, 7.5), Math.sin(theta) * speed] as [number, number, number],
        angVel: [seededRange(rng, -8, 8), seededRange(rng, -8, 8), seededRange(rng, -8, 8)] as [number, number, number],
        size: seededRange(rng, 0.14, 0.24),
      };
    });

    const bTheta = rng() * Math.PI * 2;
    const isFall = event.cause === 'fall';
    // Push falling player radially outward past the floor lip so they cleanly plunge down the abyss
    const outAngle = Math.atan2(event.z, event.x);
    const outCos = Math.cos(outAngle);
    const outSin = Math.sin(outAngle);

    const computedSpawnPos: [number, number, number] = isFall
      ? [event.x + outCos * 1.15, 0, event.z + outSin * 1.15]
      : [event.x, 0, event.z];

    const bodyVelocity: [number, number, number] = isFall
      ? [outCos * 3.6, -2.8, outSin * 3.6]
      : [
          Math.cos(bTheta) * seededRange(rng, 1.4, 2.8),
          seededRange(rng, 2.2, 3.6),
          Math.sin(bTheta) * seededRange(rng, 1.4, 2.8),
        ];

    const pTheta = isFall ? outAngle + 0.35 : bTheta + seededRange(rng, 0.6, 1.8);
    const pistolVelocity: [number, number, number] = isFall
      ? [Math.cos(pTheta) * 4.5, 2.2, Math.sin(pTheta) * 4.5]
      : [
          Math.cos(pTheta) * seededRange(rng, 5.5, 9.5),
          seededRange(rng, 6.0, 9.2),
          Math.sin(pTheta) * seededRange(rng, 5.5, 9.5),
        ];

    return {
      sparks: sparkData,
      debris: debrisData,
      blastVel: bodyVelocity,
      pistolVel: pistolVelocity,
      spawnPos: computedSpawnPos,
    };
  }, [event.cause, event.seed, event.x, event.z]);

  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    elapsedRef.current += dt;
    const t = elapsedRef.current;

    if (!switchedToRagdollRef.current) {
      setElapsed(t);
      if (t >= 0.42) {
        switchedToRagdollRef.current = true;
        setRagdollActive(true);
      }
    }

    if (lightRef.current) {
      lightRef.current.intensity = Math.max(0, 36 * Math.exp(-t * 5.2));
    }

    if (waveRef.current) {
      const s = 0.4 + t * 9.5;
      waveRef.current.scale.set(s, s, 1);
      const mat = waveRef.current.material as THREE.MeshBasicMaterial;
      mat.opacity = Math.max(0, 0.9 * (1 - t * 1.6));
      waveRef.current.visible = t < 0.72;
    }

    if (sparksRef.current) {
      const alive = t < 1.5;
      sparksRef.current.visible = alive;
      if (alive) {
        const fade = Math.max(0.01, 1 - t / 1.5);
        for (let i = 0; i < sparks.length; i++) {
          const sp = sparks[i];
          const px = sp.vx * t;
          const py = Math.max(0.05, 0.8 + sp.vy * t - 0.5 * 16 * t * t);
          const pz = sp.vz * t;
          dummy.position.set(px, py, pz);
          dummy.rotation.set(t * 7, t * 5, 0);
          dummy.scale.setScalar(sp.scale * fade);
          dummy.updateMatrix();
          sparksRef.current.setMatrixAt(i, dummy.matrix);
        }
        sparksRef.current.instanceMatrix.needsUpdate = true;
      }
    }
  });

  return (
    <group position={spawnPos}>
      {!isFallEvent && (
        <>
          <pointLight
            ref={lightRef}
            position={[0, 1.1, 0]}
            color="#ff2a6d"
            intensity={36}
            distance={15}
          />

          <mesh ref={waveRef} position={[0, 0.12, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[0.45, 0.72, 24]} />
            <meshBasicMaterial
              color="#ff2a6d"
              transparent
              opacity={0.9}
              toneMapped={false}
              depthWrite={false}
            />
          </mesh>

          <instancedMesh ref={sparksRef} args={[undefined, undefined, sparks.length]}>
            <octahedronGeometry args={[1, 0]} />
            <meshBasicMaterial color={event.color} toneMapped={false} />
          </instancedMesh>
        </>
      )}

      {/* Floating ELIMINADO badge during first 1.6s for laser kills */}
      {!isFallEvent && elapsedRef.current < 1.6 && (
        <Html position={[0, 2.25, 0]} center style={{ pointerEvents: 'none' }}>
          <div className="animate-bounce whitespace-nowrap rounded-lg border border-rose-400/70 bg-rose-600/90 px-2.5 py-0.5 text-[11px] font-black tracking-wider text-white shadow-[0_0_20px_rgba(255,42,109,0.7)]">
            ELIMINADO
          </div>
        </Html>
      )}

      {/* Stage 1 (0 -> 0.42s): Visible dying hit-stagger & crimson laser burn */}
      {!ragdollActive ? (
        <DyingStaggerMesh color={event.color} elapsed={elapsed} />
      ) : (
        <>
          {/* Stage 2 (0.42s+): Debris (only on laser explosion) + Articulated Ragdoll */}
          {!isFallEvent &&
            debris.map((d) => (
              <RigidBody
                key={d.id}
                type="dynamic"
                position={d.offset}
                linearVelocity={d.vel}
                angularVelocity={d.angVel}
                restitution={0.55}
                friction={0.45}
              >
                <mesh castShadow>
                  <boxGeometry args={[d.size, d.size * 0.7, d.size]} />
                  <meshStandardMaterial
                    color="#f1f5f9"
                    emissive={event.color}
                    emissiveIntensity={0.65}
                    roughness={0.35}
                    metalness={0.4}
                  />
                </mesh>
              </RigidBody>
            ))}

          <PhysicsRagdoll
            color={event.color}
            blastVel={blastVel}
            pistolVel={pistolVel}
            isFall={isFallEvent}
            onTorsoPosition={
              isFallEvent
                ? (lx, ly, lz) => {
                    if (liveFallCameraTarget.userId === event.userId) {
                      liveFallCameraTarget.x = spawnPos[0] + lx;
                      liveFallCameraTarget.y = spawnPos[1] + ly;
                      liveFallCameraTarget.z = spawnPos[2] + lz;
                    }
                  }
                : undefined
            }
          />
        </>
      )}
    </group>
  );
}

export function ExplosionSystem({ eliminations }: ExplosionSystemProps) {
  return (
    <group name="explosion-physics-system">
      {eliminations.map((ev) => (
        <SingleExplosion key={ev.id} event={ev} />
      ))}
    </group>
  );
}
