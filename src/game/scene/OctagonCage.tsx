'use client';

import { useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { GAME_CONSTANTS } from '@/game/constants';
import { OCTAGON_ROTATION_OFFSET } from '@/game/math/arenaGeometry';

/**
 * Generates a crisp procedural chain-link diamond fence texture matching the MMA Octagon reference.
 */
function createChainLinkTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    ctx.clearRect(0, 0, size, size);
    ctx.strokeStyle = 'rgba(28, 34, 46, 0.88)';
    ctx.lineWidth = 4;

    const step = 16;
    ctx.beginPath();
    for (let i = -size; i < size * 2; i += step) {
      ctx.moveTo(i, 0);
      ctx.lineTo(i + size, size);
      ctx.moveTo(i + size, 0);
      ctx.lineTo(i, size);
    }
    ctx.stroke();

    // Subtle metallic highlight
    ctx.strokeStyle = 'rgba(130, 155, 195, 0.25)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (let i = -size; i < size * 2; i += step) {
      ctx.moveTo(i + 1, 0);
      ctx.lineTo(i + size + 1, size);
    }
    ctx.stroke();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(11, 2.2);
  texture.needsUpdate = true;
  return texture;
}

/**
 * Generates a tileable glowing molten magma & dark volcanic crust texture for the lava lake below.
 */
function createMoltenLavaTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    // Incandescent orange-red magma base
    const baseGrad = ctx.createRadialGradient(
      size * 0.5,
      size * 0.5,
      12,
      size * 0.5,
      size * 0.5,
      size * 0.72
    );
    baseGrad.addColorStop(0, '#ff7b00');
    baseGrad.addColorStop(0.55, '#ea580c');
    baseGrad.addColorStop(1, '#b91c1c');
    ctx.fillStyle = baseGrad;
    ctx.fillRect(0, 0, size, size);

    // Dark cooled basalt crust islands so glowing lava rivers stand out sharply
    const crustSpots = [
      [42, 38, 34],
      [124, 52, 40],
      [208, 46, 32],
      [68, 128, 44],
      [172, 134, 38],
      [36, 208, 36],
      [128, 212, 42],
      [216, 198, 34],
    ];
    for (const [cx, cy, r] of crustSpots) {
      const g = ctx.createRadialGradient(cx, cy, r * 0.15, cx, cy, r);
      g.addColorStop(0, 'rgba(24, 9, 5, 0.92)');
      g.addColorStop(0.7, 'rgba(58, 14, 7, 0.78)');
      g.addColorStop(1, 'rgba(185, 28, 28, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Bright yellow-white hot magma veins snaking across the lava
    ctx.strokeStyle = 'rgba(254, 240, 138, 0.85)';
    ctx.lineWidth = 3.2;
    ctx.shadowColor = '#ffae00';
    ctx.shadowBlur = 10;
    const veins = [
      [
        [0, 88],
        [64, 76],
        [118, 96],
        [188, 82],
        [256, 88],
      ],
      [
        [0, 168],
        [72, 182],
        [142, 158],
        [204, 174],
        [256, 168],
      ],
      [
        [92, 0],
        [104, 74],
        [86, 152],
        [98, 210],
        [92, 256],
      ],
    ];
    for (const pts of veins) {
      ctx.beginPath();
      pts.forEach(([px, py], idx) => {
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3.2, 3.2);
  tex.needsUpdate = true;
  return tex;
}

/**
 * MMA Octagon Cage modeled after the user's 3D reference:
 * - Elevated cobalt/royal blue padded octagonal base skirt (8 segmented panels)
 * - 8 vertical padded blue corner posts
 * - Top & bottom padded blue rails + semi-transparent diamond chain-link fence panels
 * - 2 opposing blue-framed entrance gates
 * - Front 3-step dark metallic entrance staircase
 */
export function OctagonCage() {
  const outerR = GAME_CONSTANTS.ARENA_OUTER_RADIUS + 0.55;
  const skirtR = outerR + 0.85;
  const fenceHeight = 2.65;
  const skirtHeight = 1.85;

  const chainLinkTexture = useMemo(() => createChainLinkTexture(), []);
  const lavaTexture = useMemo(() => createMoltenLavaTexture(), []);
  const lavaY = GAME_CONSTANTS.LAVA_SURFACE_Y;
  const pitHeight = Math.abs(lavaY) + 1.2;

  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    lavaTexture.offset.x = (lavaTexture.offset.x + dt * 0.045) % 1;
    lavaTexture.offset.y = (lavaTexture.offset.y + dt * 0.028) % 1;
  });

  const geometryData = useMemo(() => {
    const corners: Array<{ x: number; z: number; angle: number }> = [];
    const sides: Array<{
      index: number;
      midX: number;
      midZ: number;
      skirtX: number;
      skirtZ: number;
      length: number;
      skirtLength: number;
      rotY: number;
      hasGate: boolean;
    }> = [];

    for (let i = 0; i < 8; i++) {
      const a = OCTAGON_ROTATION_OFFSET + (i * Math.PI) / 4;
      corners.push({
        x: Math.cos(a) * outerR,
        z: Math.sin(a) * outerR,
        angle: a,
      });
    }

    for (let i = 0; i < 8; i++) {
      const c0 = corners[i];
      const c1 = corners[(i + 1) % 8];
      const a0 = c0.angle;
      const a1 = c1.angle;
      const midAngle = (a0 + a1) * 0.5;
      const length = Math.hypot(c1.x - c0.x, c1.z - c0.z);

      const s0x = Math.cos(a0) * skirtR;
      const s0z = Math.sin(a0) * skirtR;
      const s1x = Math.cos(a1) * skirtR;
      const s1z = Math.sin(a1) * skirtR;
      const skirtLength = Math.hypot(s1x - s0x, s1z - s0z);

      sides.push({
        index: i,
        midX: (c0.x + c1.x) * 0.5,
        midZ: (c0.z + c1.z) * 0.5,
        skirtX: (s0x + s1x) * 0.5,
        skirtZ: (s0z + s1z) * 0.5,
        length,
        skirtLength,
        rotY: -midAngle + Math.PI / 2,
        // Two opposing gates: front (+Z, side 1) and back (-Z, side 5)
        hasGate: i === 1 || i === 5,
      });
    }

    return { corners, sides };
  }, [outerR, skirtR]);

  // Front entrance side (facing +Z) for the metallic stairs
  const frontSide = geometryData.sides[1];

  return (
    <group name="mma-octagon-cage">
      {/* Deep Hollow Octagonal Abyss Pit Shaft with Molten Lava Below! */}
      <group name="abyss-pit-shaft">
        {/* 8 vertical inner pit walls (inward-facing only so they NEVER block an external camera!) */}
        {geometryData.sides.map((side) => (
          <mesh
            key={`pit-wall-${side.index}`}
            position={[side.midX, -pitHeight / 2, side.midZ]}
            rotation={[0, side.rotY + Math.PI, 0]}
          >
            <planeGeometry args={[side.length + 0.15, pitHeight]} />
            <meshStandardMaterial
              color="#1c1218"
              emissive="#3b0d0c"
              emissiveIntensity={0.28}
              roughness={0.85}
              metalness={0.2}
              side={THREE.FrontSide}
            />
          </mesh>
        ))}

        {/* Horizontal glowing depth rings transitioning from neon cyan to fiery magma */}
        {[-3.5, -7.5, -11.5, -15.2].map((yPos, idx) => (
          <mesh
            key={`depth-ring-${idx}`}
            position={[0, yPos, 0]}
            rotation={[-Math.PI / 2, 0, OCTAGON_ROTATION_OFFSET]}
          >
            <ringGeometry args={[outerR - 0.38, outerR, 8]} />
            <meshBasicMaterial
              color={idx >= 2 ? '#ff5500' : idx === 1 ? '#fb923c' : '#00e5ff'}
              transparent
              opacity={0.78 - idx * 0.08}
              toneMapped={false}
              side={THREE.DoubleSide}
            />
          </mesh>
        ))}

        {/* Fiery lava under-glow illuminating chasm walls & falling characters */}
        <pointLight position={[0, lavaY + 4.5, 0]} intensity={145} distance={65} color="#ff5500" />
        <pointLight position={[0, -6, 0]} intensity={65} distance={55} color="#fb923c" />

        {/* Animated Molten Lava Lake at the bottom of the precipice (crisp full contrast even on LOW / Glow OFF) */}
        <mesh position={[0, lavaY, 0]} rotation={[-Math.PI / 2, 0, OCTAGON_ROTATION_OFFSET]}>
          <circleGeometry args={[outerR + 0.8, 8]} />
          <meshBasicMaterial
            map={lavaTexture}
            toneMapped={false}
          />
        </mesh>

        {/* Bright incandescent magma rim around the lava pool */}
        <mesh position={[0, lavaY + 0.05, 0]} rotation={[-Math.PI / 2, 0, OCTAGON_ROTATION_OFFSET]}>
          <ringGeometry args={[outerR - 1.1, outerR + 0.2, 8]} />
          <meshBasicMaterial
            color="#ff9500"
            transparent
            opacity={0.62}
            toneMapped={false}
          />
        </mesh>
      </group>

      {/* 8 Cobalt Blue Padded Base Skirt Panels */}
      {geometryData.sides.map((side) => (
        <group
          key={`skirt-${side.index}`}
          position={[side.skirtX, -skirtHeight / 2 - 0.12, side.skirtZ]}
          rotation={[0, side.rotY, 0]}
        >
          <mesh castShadow receiveShadow>
            <boxGeometry args={[side.skirtLength * 0.97, skirtHeight, 0.72]} />
            <meshStandardMaterial
              color="#304ec4"
              roughness={0.42}
              metalness={0.1}
            />
          </mesh>
          {/* Top padded lip */}
          <mesh position={[0, skirtHeight / 2 + 0.06, -0.25]} receiveShadow>
            <boxGeometry args={[side.skirtLength * 0.98, 0.14, 1.25]} />
            <meshStandardMaterial
              color="#1f3287"
              roughness={0.5}
              metalness={0.1}
            />
          </mesh>
        </group>
      ))}

      {/* 8 Vertical Padded Royal-Blue Corner Posts */}
      {geometryData.corners.map((corner, idx) => (
        <group
          key={`post-${idx}`}
          position={[corner.x, fenceHeight / 2 - 0.05, corner.z]}
          rotation={[0, -corner.angle, 0]}
        >
          <mesh castShadow receiveShadow>
            <boxGeometry args={[0.46, fenceHeight + 0.12, 0.56]} />
            <meshStandardMaterial
              color="#3b5ce6"
              roughness={0.36}
              metalness={0.1}
            />
          </mesh>
          {/* Subtle neon accent strip facing inward */}
          <mesh position={[-0.24, 0, 0]}>
            <boxGeometry args={[0.04, fenceHeight - 0.2, 0.08]} />
            <meshStandardMaterial
              color="#00e5ff"
              emissive="#00e5ff"
              emissiveIntensity={1.2}
              toneMapped={false}
            />
          </mesh>
        </group>
      ))}

      {/* 8 Fence Panels (Chain-Link Mesh + Top/Bottom Blue Rails + 2 Gates) */}
      {geometryData.sides.map((side) => (
        <group
          key={`fence-${side.index}`}
          position={[side.midX, fenceHeight / 2, side.midZ]}
          rotation={[0, side.rotY, 0]}
        >
          {/* Top blue padded rail */}
          <mesh position={[0, fenceHeight / 2, 0]} castShadow>
            <boxGeometry args={[side.length, 0.18, 0.18]} />
            <meshStandardMaterial color="#2740b0" roughness={0.4} metalness={0.15} />
          </mesh>

          {/* Bottom blue rail */}
          <mesh position={[0, -fenceHeight / 2 + 0.06, 0]}>
            <boxGeometry args={[side.length, 0.14, 0.16]} />
            <meshStandardMaterial color="#1f338f" roughness={0.45} metalness={0.15} />
          </mesh>

          {/* Semi-transparent diamond chain-link fence */}
          <mesh>
            <planeGeometry args={[side.length - 0.35, fenceHeight - 0.16]} />
            <meshStandardMaterial
              map={chainLinkTexture}
              transparent
              opacity={0.72}
              alphaTest={0.08}
              side={THREE.DoubleSide}
              roughness={0.6}
              metalness={0.5}
              depthWrite={false}
            />
          </mesh>

          {/* Gate door frame on opposing sides (matches reference images) */}
          {side.hasGate && (
            <group position={[0, -0.02, 0.02]}>
              {/* Left gate post */}
              <mesh position={[-1.45, 0, 0]}>
                <boxGeometry args={[0.14, fenceHeight - 0.15, 0.16]} />
                <meshStandardMaterial color="#2a45bf" roughness={0.4} metalness={0.15} />
              </mesh>
              {/* Right gate post */}
              <mesh position={[1.45, 0, 0]}>
                <boxGeometry args={[0.14, fenceHeight - 0.15, 0.16]} />
                <meshStandardMaterial color="#2a45bf" roughness={0.4} metalness={0.15} />
              </mesh>
              {/* Gate inner top bar */}
              <mesh position={[0, fenceHeight / 2 - 0.18, 0]}>
                <boxGeometry args={[2.9, 0.12, 0.14]} />
                <meshStandardMaterial color="#2a45bf" roughness={0.4} metalness={0.15} />
              </mesh>
            </group>
          )}
        </group>
      ))}

      {/* Front 3-Step Metallic Staircase (matches reference preview 1 & 4) */}
      {frontSide && (
        <group
          position={[frontSide.skirtX, -skirtHeight, frontSide.skirtZ + 1.35]}
          rotation={[0, frontSide.rotY, 0]}
        >
          {[0, 1, 2].map((step) => (
            <mesh
              key={`step-${step}`}
              position={[0, 0.35 + step * 0.48, 0.9 - step * 0.58]}
              castShadow
              receiveShadow
            >
              <boxGeometry args={[2.7, 0.1, 0.56]} />
              <meshStandardMaterial color="#424954" roughness={0.55} metalness={0.65} />
            </mesh>
          ))}
          {/* Stair side stringers */}
          {[-1.36, 1.36].map((sx, idx) => (
            <mesh
              key={`stringer-${idx}`}
              position={[sx, 0.85, 0.32]}
              rotation={[-0.68, 0, 0]}
              castShadow
            >
              <boxGeometry args={[0.1, 0.18, 2.35]} />
              <meshStandardMaterial color="#2d333d" roughness={0.5} metalness={0.7} />
            </mesh>
          ))}
        </group>
      )}
    </group>
  );
}
