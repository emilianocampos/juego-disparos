'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { WorldBadgeSprite } from '@/game/scene/WorldBadgeSprite';
import {
  RigidBody,
  useSphericalJoint,
  type RapierRigidBody,
} from '@react-three/rapier';
import { GAME_CONSTANTS } from '@/game/constants';
import { getActiveRadiusForRound } from '@/game/math/arenaGeometry';
import { isPointInsideOctagon } from '@/game/math/raycast';
import { createPrng, seededRange } from '@/game/math/prng';
import { audioManager } from '@/game/audio/audioManager';
import {
  liveFallCameraTarget,
  useGameStore,
  type EliminationEvent,
} from '@/game/store/useGameStore';

interface ExplosionSystemProps {
  eliminations: EliminationEvent[];
}

const dummy = new THREE.Object3D();
const tmpColor = new THREE.Color();
const SPARK_PALETTE = ['#ffffff', '#fef08a', '#facc15', '#fb923c'];
const LAVA_PALETTE = ['#fef08a', '#facc15', '#ff7b00', '#ff3d00'];

let cachedOilTextures: THREE.CanvasTexture[] | null = null;

/**
 * Generates 4 organic procedural black-oil splatter textures with crisp white liquid specular gloss ("aceite negro con brillo blanco").
 */
function getGlossyOilTexture(seed: number): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;

  if (!cachedOilTextures) {
    cachedOilTextures = [0, 1, 2, 3].map((variant) => {
      const size = 256;
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');

      if (ctx) {
        const rng = createPrng(9137 + variant * 1777);
        const cx = size * 0.5;
        const cy = size * 0.5;
        const baseR = 64;
        const p1 = rng() * Math.PI * 2;
        const p2 = rng() * Math.PI * 2;
        const p3 = rng() * Math.PI * 2;

        const puddleRadiusAt = (theta: number) =>
          baseR *
          (1 +
            0.22 * Math.sin(3 * theta + p1) +
            0.14 * Math.cos(5 * theta + p2) +
            0.08 * Math.sin(7 * theta + p3));

        // 1. Main organic pitch-black oil puddle
        ctx.beginPath();
        const steps = 72;
        for (let i = 0; i <= steps; i++) {
          const theta = (i / steps) * Math.PI * 2;
          const r = puddleRadiusAt(theta);
          const px = cx + Math.cos(theta) * r;
          const py = cy + Math.sin(theta) * r;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();

        const oilGrad = ctx.createRadialGradient(
          cx - 14,
          cy - 14,
          6,
          cx,
          cy,
          baseR * 1.35
        );
        oilGrad.addColorStop(0, 'rgba(15, 19, 28, 0.98)');
        oilGrad.addColorStop(0.55, 'rgba(5, 6, 10, 0.98)');
        oilGrad.addColorStop(1, 'rgba(2, 3, 5, 0.96)');
        ctx.fillStyle = oilGrad;
        ctx.fill();

        // Subtle wet silver-white outer meniscus rim
        ctx.strokeStyle = 'rgba(226, 232, 240, 0.24)';
        ctx.lineWidth = 1.6;
        ctx.stroke();

        // 2. Crisp white glossy liquid highlight arcs on main oil pool ("brillo blanco")
        ctx.save();
        ctx.lineCap = 'round';

        // Soft white glow halo around primary specular arc
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.32)';
        ctx.lineWidth = 8.5;
        ctx.beginPath();
        for (let i = 0; i <= 18; i++) {
          const theta = -2.55 + (i / 18) * 1.15;
          const r = puddleRadiusAt(theta) * 0.72;
          const px = cx + Math.cos(theta) * r;
          const py = cy + Math.sin(theta) * r;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.stroke();

        // Sharp pure-white wet specular reflection streak
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
        ctx.lineWidth = 3.6;
        ctx.stroke();

        // Secondary inner curved white liquid sheen
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.74)';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.arc(cx - 8, cy - 6, baseR * 0.34, -2.3, -1.15);
        ctx.stroke();

        // Bright pinpoint white specular glints
        ctx.fillStyle = 'rgba(255, 255, 255, 0.96)';
        ctx.beginPath();
        ctx.ellipse(cx - 26, cy - 30, 5.2, 2.6, -0.55, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(cx + 18, cy + 16, 2.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        // 3. Surrounding splattered black oil droplets, each with its own white gloss glint
        for (let d = 0; d < 11; d++) {
          const ang = (d / 11) * Math.PI * 2 + seededRange(rng, -0.22, 0.22);
          const dist = baseR * seededRange(rng, 1.18, 1.72);
          const dr = seededRange(rng, 4.5, 13.5);
          const dx = cx + Math.cos(ang) * dist;
          const dy = cy + Math.sin(ang) * dist;

          // Elongated radial splatter drop
          ctx.save();
          ctx.translate(dx, dy);
          ctx.rotate(ang);
          ctx.fillStyle = 'rgba(4, 5, 9, 0.97)';
          ctx.beginPath();
          ctx.ellipse(0, 0, dr * 1.32, dr * 0.85, 0, 0, Math.PI * 2);
          ctx.fill();

          // Crisp white gloss dot on the droplet
          ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
          ctx.beginPath();
          ctx.ellipse(
            -dr * 0.32,
            -dr * 0.24,
            Math.max(1.4, dr * 0.34),
            Math.max(1.0, dr * 0.19),
            -0.4,
            0,
            Math.PI * 2
          );
          ctx.fill();
          ctx.restore();
        }
      }

      const tex = new THREE.CanvasTexture(canvas);
      tex.needsUpdate = true;
      return tex;
    });
  }

  return cachedOilTextures[Math.abs(seed) % cachedOilTextures.length];
}

/**
 * Staged hit-reaction animation (0s -> 0.42s):
 * Shows the character getting struck by the laser,
 * glowing crimson/white, flinching & tilting backward before collapsing into the ragdoll.
 */
function DyingStaggerMesh({ color, elapsed }: { color: string; elapsed: number }) {
  const progress = Math.min(1, elapsed / 0.42);
  const tiltBack = progress * 0.65;
  const flash = 1.6 + Math.sin(elapsed * 45) * 0.8;

  return (
    <group
      position={[-progress * 0.25, 0, 0]}
      rotation={[0, 0, tiltBack]}
      scale={GAME_CONSTANTS.CHARACTER_SCALE}
    >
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
  inLava = false,
  onTorsoPosition,
}: {
  color: string;
  blastVel: [number, number, number];
  pistolVel: [number, number, number];
  isFall?: boolean;
  inLava?: boolean;
  onTorsoPosition?: (lx: number, ly: number, lz: number) => void;
}) {
  const torsoRef = useRef<RapierRigidBody>(null!);
  const headRef = useRef<RapierRigidBody>(null!);
  const leftArmRef = useRef<RapierRigidBody>(null!);
  const rightArmRef = useRef<RapierRigidBody>(null!);
  const leftLegRef = useRef<RapierRigidBody>(null!);
  const rightLegRef = useRef<RapierRigidBody>(null!);
  const followLightRef = useRef<THREE.PointLight>(null);
  const lavaDragAppliedRef = useRef(false);

  useFrame(() => {
    if (!torsoRef.current) return;
    const tr = torsoRef.current.translation();
    if (followLightRef.current) {
      followLightRef.current.position.set(tr.x, tr.y + 1.4, tr.z);
    }
    if (isFall && inLava && !lavaDragAppliedRef.current) {
      lavaDragAppliedRef.current = true;
      torsoRef.current.setLinearDamping(8.5);
      torsoRef.current.setAngularDamping(8.5);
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

  const bodyEmissive = inLava ? '#ff4500' : isFall ? color : '#000000';
  const bodyEmissiveIntensity = inLava ? 1.35 : isFall ? 0.28 : 0;

  return (
    <group>
      {isFall && (
        <pointLight
          ref={followLightRef}
          position={[0, 2.2, 0]}
          color={inLava ? '#ff6a00' : '#38bdf8'}
          intensity={inLava ? 85 : 55}
          distance={24}
        />
      )}
      <RigidBody
        ref={torsoRef}
        type="dynamic"
        position={[-0.22, 0.88, 0]}
        linearVelocity={blastVel}
        angularVelocity={isFall ? [6.8, 3.6, -6.4] : [5.2, 3.2, -5.8]}
        restitution={isFall ? 0.08 : 0.35}
        friction={0.65}
        linearDamping={isFall ? 0.05 : 0.25}
      >
        <mesh castShadow>
          <boxGeometry args={[0.32, 0.5, 0.42]} />
          <meshStandardMaterial
            color="#0f172a"
            emissive={bodyEmissive}
            emissiveIntensity={bodyEmissiveIntensity}
            roughness={0.36}
            metalness={0.45}
          />
        </mesh>
        {isFall && (
          <WorldBadgeSprite
            position={[0, 1.35, 0]}
            text={inLava ? '🔥 ¡CAYÓ A LA LAVA!' : '¡CAYENDO AL VACÍO!'}
            bgColor={inLava ? 'rgba(234, 88, 12, 0.94)' : 'rgba(225, 29, 72, 0.92)'}
            borderColor={inLava ? '#fef08a' : '#67e8f9'}
            scale={1.05}
          />
        )}
      </RigidBody>

      <RigidBody
        ref={headRef}
        type="dynamic"
        position={[-0.32, 1.3, 0]}
        linearVelocity={[blastVel[0] * 1.15, blastVel[1] * 1.1, blastVel[2] * 1.15]}
        restitution={isFall ? 0.08 : 0.4}
        friction={0.5}
      >
        <mesh castShadow>
          <boxGeometry args={[0.28, 0.28, 0.28]} />
          <meshStandardMaterial
            color="#111827"
            emissive={inLava ? '#ff4500' : '#000000'}
            emissiveIntensity={inLava ? 1.1 : 0}
            roughness={0.35}
            metalness={0.42}
          />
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
        restitution={isFall ? 0.08 : 0.35}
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
        restitution={isFall ? 0.08 : 0.35}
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
        restitution={isFall ? 0.08 : 0.35}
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
        restitution={isFall ? 0.08 : 0.35}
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
        restitution={isFall ? 0.1 : 0.55}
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

function SingleExplosion({
  event,
  activeFloorRadius,
}: {
  event: EliminationEvent;
  activeFloorRadius: number;
}) {
  const lightRef = useRef<THREE.PointLight>(null);
  const waveRef = useRef<THREE.Mesh>(null);
  const sparksRef = useRef<THREE.InstancedMesh>(null);
  const oilDropsRef = useRef<THREE.InstancedMesh>(null);
  const oilPuddleRef = useRef<THREE.Mesh>(null);

  // Lava impact splash refs (for falling characters hitting the lava lake below)
  const lavaParticlesRef = useRef<THREE.InstancedMesh>(null);
  const lavaRingOuterRef = useRef<THREE.Mesh>(null);
  const lavaRingInnerRef = useRef<THREE.Mesh>(null);
  const lavaFlashRef = useRef<THREE.PointLight>(null);

  const [elapsed, setElapsed] = useState(0);
  const elapsedRef = useRef(0);
  const isFallEvent = event.cause === 'fall';
  const switchedToRagdollRef = useRef(isFallEvent);
  const [ragdollActive, setRagdollActive] = useState(isFallEvent);

  const lavaHitRef = useRef<{ time: number; lx: number; lz: number } | null>(null);
  const [inLava, setInLava] = useState(false);

  const oilTexture = useMemo(
    () => (isFallEvent ? null : getGlossyOilTexture(event.seed)),
    [event.seed, isFallEvent]
  );

  const {
    sparks,
    oilDroplets,
    lavaParticles,
    debris,
    blastVel,
    pistolVel,
    spawnPos,
    oilRotation,
    oilFinalScale,
  } = useMemo(() => {
    const rng = createPrng(event.seed);

    // 48 bright metallic electric sparks (white, yellow, gold, orange) that bounce on the floor
    const sparkData = Array.from({ length: 48 }, (_, idx) => {
      const theta = rng() * Math.PI * 2;
      const speed = seededRange(rng, 4.2, 13.5);
      return {
        vx: Math.cos(theta) * speed,
        vy: seededRange(rng, 2.5, 9.2),
        vz: Math.sin(theta) * speed,
        scale: seededRange(rng, 0.06, 0.16),
        colorHex: SPARK_PALETTE[idx % SPARK_PALETTE.length],
      };
    });

    // 18 flying black oil droplets arcing out from torso onto the floor
    const oilDropData = Array.from({ length: 18 }, () => {
      const theta = rng() * Math.PI * 2;
      const speed = seededRange(rng, 1.4, 4.8);
      return {
        vx: Math.cos(theta) * speed,
        vy: seededRange(rng, 1.2, 4.2),
        vz: Math.sin(theta) * speed,
        scale: seededRange(rng, 0.06, 0.14),
      };
    });

    // 42 molten lava splash droplets erupting upward when a falling player hits the lava lake
    const lavaData = Array.from({ length: 42 }, (_, idx) => {
      const theta = rng() * Math.PI * 2;
      const speed = seededRange(rng, 1.6, 7.2);
      return {
        vx: Math.cos(theta) * speed,
        vy: seededRange(rng, 7.5, 16.5),
        vz: Math.sin(theta) * speed,
        scale: seededRange(rng, 0.14, 0.34),
        colorHex: LAVA_PALETTE[idx % LAVA_PALETTE.length],
      };
    });

    const debrisData = Array.from({ length: 6 }, (_, idx) => {
      const theta = (idx / 6) * Math.PI * 2 + seededRange(rng, -0.35, 0.35);
      const speed = seededRange(rng, 3.2, 7.2);
      return {
        id: idx,
        offset: [
          Math.cos(theta) * 0.25,
          0.7 + seededRange(rng, 0, 0.4),
          Math.sin(theta) * 0.25,
        ] as [number, number, number],
        vel: [
          Math.cos(theta) * speed,
          seededRange(rng, 3.8, 7.5),
          Math.sin(theta) * speed,
        ] as [number, number, number],
        angVel: [
          seededRange(rng, -8, 8),
          seededRange(rng, -8, 8),
          seededRange(rng, -8, 8),
        ] as [number, number, number],
        size: seededRange(rng, 0.14, 0.24),
      };
    });

    const bTheta = rng() * Math.PI * 2;
    const isFall = event.cause === 'fall';
    const outAngle = Math.atan2(event.z, event.x);
    const outCos = Math.cos(outAngle);
    const outSin = Math.sin(outAngle);

    const computedSpawnPos: [number, number, number] = isFall
      ? [event.x + outCos * 0.65, 0, event.z + outSin * 0.65]
      : [event.x, 0, event.z];

    const bodyVelocity: [number, number, number] = isFall
      ? [outCos * 1.15, -3.2, outSin * 1.15]
      : [
          Math.cos(bTheta) * seededRange(rng, 1.4, 2.8),
          seededRange(rng, 2.2, 3.6),
          Math.sin(bTheta) * seededRange(rng, 1.4, 2.8),
        ];

    const pTheta = isFall ? outAngle + 0.35 : bTheta + seededRange(rng, 0.6, 1.8);
    const pistolVelocity: [number, number, number] = isFall
      ? [Math.cos(pTheta) * 4.2, 2.0, Math.sin(pTheta) * 4.2]
      : [
          Math.cos(pTheta) * seededRange(rng, 5.5, 9.5),
          seededRange(rng, 6.0, 9.2),
          Math.sin(pTheta) * seededRange(rng, 5.5, 9.5),
        ];

    return {
      sparks: sparkData,
      oilDroplets: oilDropData,
      lavaParticles: lavaData,
      debris: debrisData,
      blastVel: bodyVelocity,
      pistolVel: pistolVelocity,
      spawnPos: computedSpawnPos,
      oilRotation: rng() * Math.PI * 2,
      oilFinalScale: seededRange(rng, 2.25, 2.75),
    };
  }, [event.cause, event.seed, event.x, event.z]);

  // Initialize per-instance spark & lava droplet colors once on mount
  useEffect(() => {
    if (sparksRef.current) {
      sparks.forEach((sp, idx) => {
        tmpColor.set(sp.colorHex);
        sparksRef.current?.setColorAt(idx, tmpColor);
      });
      if (sparksRef.current.instanceColor) {
        sparksRef.current.instanceColor.needsUpdate = true;
      }
    }
    if (lavaParticlesRef.current) {
      lavaParticles.forEach((lp, idx) => {
        tmpColor.set(lp.colorHex);
        lavaParticlesRef.current?.setColorAt(idx, tmpColor);
      });
      if (lavaParticlesRef.current.instanceColor) {
        lavaParticlesRef.current.instanceColor.needsUpdate = true;
      }
    }
  }, [lavaParticles, sparks]);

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
      lightRef.current.intensity = Math.max(0, 40 * Math.exp(-t * 5.2));
    }

    if (waveRef.current) {
      const s = 0.4 + t * 9.5;
      waveRef.current.scale.set(s, s, 1);
      const mat = waveRef.current.material as THREE.MeshBasicMaterial;
      mat.opacity = Math.max(0, 0.9 * (1 - t * 1.6));
      waveRef.current.visible = t < 0.72;
    }

    // Electric sparks bursting and bouncing off the arena floor
    if (sparksRef.current) {
      const alive = t < 1.65;
      sparksRef.current.visible = alive;
      if (alive) {
        const fade = Math.max(0.01, 1 - t / 1.65);
        for (let i = 0; i < sparks.length; i++) {
          const sp = sparks[i];
          const px = sp.vx * t * 0.92;
          let py = 0.88 + sp.vy * t - 0.5 * 19 * t * t;
          if (py < 0.04) {
            // Bounce spark off the mat floor
            py = 0.04 + Math.abs(py - 0.04) * 0.36;
          }
          const pz = sp.vz * t * 0.92;
          dummy.position.set(px, py, pz);
          dummy.rotation.set(t * 11 + i, Math.atan2(sp.vz, sp.vx), t * 7);
          dummy.scale.set(sp.scale * 2.2 * fade, sp.scale * 0.75 * fade, sp.scale * 0.75 * fade);
          dummy.updateMatrix();
          sparksRef.current.setMatrixAt(i, dummy.matrix);
        }
        sparksRef.current.instanceMatrix.needsUpdate = true;
      }
    }

    // Flying black oil droplets arcing onto the floor
    if (oilDropsRef.current) {
      const alive = t < 0.65;
      oilDropsRef.current.visible = alive;
      if (alive) {
        for (let i = 0; i < oilDroplets.length; i++) {
          const od = oilDroplets[i];
          const px = od.vx * t;
          const rawY = 0.82 + od.vy * t - 0.5 * 20 * t * t;
          const py = Math.max(0.015, rawY);
          const pz = od.vz * t;
          const landed = rawY <= 0.02;
          dummy.position.set(px, py, pz);
          dummy.rotation.set(0, 0, 0);
          dummy.scale.set(
            od.scale * (landed ? 1.5 : 1),
            od.scale * (landed ? 0.2 : 1),
            od.scale * (landed ? 1.5 : 1)
          );
          dummy.updateMatrix();
          oilDropsRef.current.setMatrixAt(i, dummy.matrix);
        }
        oilDropsRef.current.instanceMatrix.needsUpdate = true;
      }
    }

    // Expanding persistent black oil puddle on the floor
    if (oilPuddleRef.current) {
      const spread = Math.min(1, t / 0.34);
      const eased = 1 - Math.pow(1 - spread, 3);
      const s = Math.max(0.15, oilFinalScale * eased);
      oilPuddleRef.current.scale.set(s, s, 1);
    }

    // Molten Lava Splash Fountain once falling ragdoll hits LAVA_SURFACE_Y
    if (isFallEvent && lavaHitRef.current) {
      const hit = lavaHitRef.current;
      const lt = Math.max(0, t - hit.time);
      const lavaY = GAME_CONSTANTS.LAVA_SURFACE_Y;
      const splashAlive = lt < 2.2;

      if (lavaParticlesRef.current) {
        lavaParticlesRef.current.visible = splashAlive;
        if (splashAlive) {
          const fade = Math.max(0.01, 1 - lt / 2.2);
          for (let i = 0; i < lavaParticles.length; i++) {
            const lp = lavaParticles[i];
            const px = hit.lx + lp.vx * lt;
            const py = Math.max(
              lavaY - 0.1,
              lavaY + 0.2 + lp.vy * lt - 0.5 * 19 * lt * lt
            );
            const pz = hit.lz + lp.vz * lt;
            dummy.position.set(px, py, pz);
            dummy.rotation.set(lt * 6 + i, lt * 4, 0);
            dummy.scale.setScalar(lp.scale * fade);
            dummy.updateMatrix();
            lavaParticlesRef.current.setMatrixAt(i, dummy.matrix);
          }
          lavaParticlesRef.current.instanceMatrix.needsUpdate = true;
        }
      }

      if (lavaRingOuterRef.current) {
        lavaRingOuterRef.current.visible = lt < 1.6;
        lavaRingOuterRef.current.position.set(hit.lx, lavaY + 0.08, hit.lz);
        const rs = 0.6 + lt * 7.5;
        lavaRingOuterRef.current.scale.set(rs, rs, 1);
        const mat = lavaRingOuterRef.current.material as THREE.MeshBasicMaterial;
        mat.opacity = Math.max(0, 0.92 * (1 - lt / 1.6));
      }

      if (lavaRingInnerRef.current) {
        lavaRingInnerRef.current.visible = lt < 1.3;
        lavaRingInnerRef.current.position.set(hit.lx, lavaY + 0.1, hit.lz);
        const rs = 0.35 + lt * 4.2;
        lavaRingInnerRef.current.scale.set(rs, rs, 1);
        const mat = lavaRingInnerRef.current.material as THREE.MeshBasicMaterial;
        mat.opacity = Math.max(0, 0.95 * (1 - lt / 1.3));
      }

      if (lavaFlashRef.current) {
        lavaFlashRef.current.position.set(hit.lx, lavaY + 2.0, hit.lz);
        lavaFlashRef.current.intensity = Math.max(0, 130 * Math.exp(-lt * 2.8));
      }
    }
  });

  const puddleStillOnIntactFloor =
    !isFallEvent && isPointInsideOctagon(event.x, event.z, activeFloorRadius - 0.3);

  return (
    <group position={spawnPos}>
      {!isFallEvent && (
        <>
          <pointLight
            ref={lightRef}
            position={[0, 1.1, 0]}
            color="#facc15"
            intensity={40}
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

          {/* 48 incandescent metallic sparks ("partículas de chispas") */}
          <instancedMesh ref={sparksRef} args={[undefined, undefined, sparks.length]}>
            <octahedronGeometry args={[1, 0]} />
            <meshBasicMaterial color="#ffffff" toneMapped={false} />
          </instancedMesh>

          {/* 18 flying black oil splatter droplets */}
          <instancedMesh ref={oilDropsRef} args={[undefined, undefined, oilDroplets.length]}>
            <sphereGeometry args={[1, 8, 8]} />
            <meshPhysicalMaterial
              color="#050609"
              roughness={0.04}
              metalness={0.15}
              clearcoat={1}
              clearcoatRoughness={0.03}
            />
          </instancedMesh>

          {/* Persistent Black Oil Splatter Puddle with White Specular Shine ("aceite negro con brillo blanco") */}
          {puddleStillOnIntactFloor && oilTexture && (
            <mesh
              ref={oilPuddleRef}
              position={[0, 0.014, 0]}
              rotation={[-Math.PI / 2, 0, oilRotation]}
            >
              <planeGeometry args={[1, 1]} />
              <meshPhysicalMaterial
                map={oilTexture}
                transparent
                roughness={0.03}
                metalness={0.14}
                clearcoat={1}
                clearcoatRoughness={0.02}
                reflectivity={1}
                depthWrite={false}
                polygonOffset
                polygonOffsetFactor={-1}
              />
            </mesh>
          )}
        </>
      )}

      {/* Molten Lava Impact Splash Particles & Magma Shockwave Rings */}
      {isFallEvent && (
        <>
          <instancedMesh
            ref={lavaParticlesRef}
            visible={false}
            args={[undefined, undefined, lavaParticles.length]}
          >
            <dodecahedronGeometry args={[1, 0]} />
            <meshBasicMaterial color="#ffffff" toneMapped={false} />
          </instancedMesh>

          <mesh
            ref={lavaRingOuterRef}
            visible={false}
            rotation={[-Math.PI / 2, 0, 0]}
          >
            <ringGeometry args={[0.55, 0.88, 24]} />
            <meshBasicMaterial
              color="#ff5500"
              transparent
              opacity={0}
              toneMapped={false}
              depthWrite={false}
            />
          </mesh>

          <mesh
            ref={lavaRingInnerRef}
            visible={false}
            rotation={[-Math.PI / 2, 0, 0]}
          >
            <ringGeometry args={[0.25, 0.58, 24]} />
            <meshBasicMaterial
              color="#fef08a"
              transparent
              opacity={0}
              toneMapped={false}
              depthWrite={false}
            />
          </mesh>

          <pointLight
            ref={lavaFlashRef}
            intensity={0}
            distance={28}
            color="#ff7b00"
          />
        </>
      )}

      {/* Floating ELIMINADO badge during first 1.6s for laser kills */}
      {!isFallEvent && elapsedRef.current < 1.6 && (
        <WorldBadgeSprite
          position={[0, 2.25, 0]}
          text="ELIMINADO"
          bgColor="rgba(225, 29, 72, 0.92)"
          borderColor="#fb7185"
          scale={1.05}
        />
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
            inLava={inLava}
            onTorsoPosition={
              isFallEvent
                ? (lx, ly, lz) => {
                    const worldX = spawnPos[0] + lx;
                    const worldY = spawnPos[1] + ly;
                    const worldZ = spawnPos[2] + lz;

                    if (liveFallCameraTarget.userId === event.userId) {
                      liveFallCameraTarget.x = worldX;
                      liveFallCameraTarget.y = Math.max(
                        GAME_CONSTANTS.LAVA_SURFACE_Y - 0.2,
                        worldY
                      );
                      liveFallCameraTarget.z = worldZ;
                    }

                    if (
                      !lavaHitRef.current &&
                      worldY <= GAME_CONSTANTS.LAVA_SURFACE_Y + 0.75
                    ) {
                      lavaHitRef.current = {
                        time: elapsedRef.current,
                        lx,
                        lz,
                      };
                      setInLava(true);
                      useGameStore.getState().triggerCameraShake(0.65);
                      audioManager.playExplosion({ x: worldX, z: worldZ });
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
  const roundNumber = useGameStore((s) => s.roundNumber);
  const activeFloorRadius = getActiveRadiusForRound(roundNumber);

  return (
    <group name="explosion-physics-system">
      {eliminations.map((ev) => (
        <SingleExplosion
          key={ev.id}
          event={ev}
          activeFloorRadius={activeFloorRadius}
        />
      ))}
    </group>
  );
}
