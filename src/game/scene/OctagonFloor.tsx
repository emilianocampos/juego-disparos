'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { RigidBody, CuboidCollider, CylinderCollider } from '@react-three/rapier';
import { GAME_CONSTANTS } from '@/game/constants';
import {
  generateArenaTiles,
  getActiveRadiusForRound,
  OCTAGON_ROTATION_OFFSET,
  type ArenaTile,
} from '@/game/math/arenaGeometry';

interface OctagonFloorProps {
  seed: number;
  roundNumber: number;
}

/**
 * Generates a crisp procedural tactical MMA carbon-weave mat texture.
 */
function createTacticalMatTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    ctx.fillStyle = '#333b4a';
    ctx.fillRect(0, 0, size, size);

    // Subtle diagonal carbon-weave MMA canvas grip pattern
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
    ctx.lineWidth = 1;
    const step = 8;
    ctx.beginPath();
    for (let i = -size; i < size * 2; i += step) {
      ctx.moveTo(i, 0);
      ctx.lineTo(i + size, size);
      ctx.moveTo(i + size, 0);
      ctx.lineTo(i, size);
    }
    ctx.stroke();

    // Subtle tactical micro-grid lines
    ctx.strokeStyle = 'rgba(0, 229, 255, 0.045)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(size, 0);
    ctx.moveTo(0, 0);
    ctx.lineTo(0, size);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(0.55, 0.55);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Builds an exact 3D beveled trapezoidal / wedge tile prism in XZ space
 * centered at (0, 0, 0) (if `worldSpace` is false) or directly at `(tile.x, 0, tile.z)` (if `worldSpace` is true).
 */
function buildTrapezoidTileGeometry(tile: ArenaTile, worldSpace: boolean): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  const ox = worldSpace ? tile.x : 0;
  const oz = worldSpace ? tile.z : 0;

  // Shape is in XY; after rotateX(Math.PI / 2), shape Y maps to +Z and extrude +Z maps to -Y (downward thickness)
  tile.localPoly.forEach(([lx, lz], idx) => {
    const px = ox + lx;
    const py = oz + lz;
    if (idx === 0) {
      shape.moveTo(px, py);
    } else {
      shape.lineTo(px, py);
    }
  });
  shape.closePath();

  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: 0.3,
    bevelEnabled: true,
    bevelThickness: 0.025,
    bevelSize: 0.025,
    bevelSegments: 1,
  });
  // Rotate so top face sits flush at y = 0 and thickness extends down to y = -0.35
  geom.rotateX(Math.PI / 2);
  geom.translate(0, -0.025, 0);
  return geom;
}

/**
 * Concatenates multiple non-indexed / indexed BufferGeometries into a single draw-call mesh.
 */
function mergeTileGeometries(tiles: ArenaTile[]): THREE.BufferGeometry | null {
  if (tiles.length === 0) return null;

  const parts = tiles.map((t) => {
    const g = buildTrapezoidTileGeometry(t, true);
    const nonIdx = g.index ? g.toNonIndexed() : g;
    if (nonIdx !== g) g.dispose();
    return nonIdx;
  });

  let totalVerts = 0;
  for (const p of parts) {
    totalVerts += p.attributes.position.count;
  }

  const posArr = new Float32Array(totalVerts * 3);
  const normArr = new Float32Array(totalVerts * 3);
  const uvArr = new Float32Array(totalVerts * 2);

  let vOffset = 0;
  for (const p of parts) {
    const count = p.attributes.position.count;
    posArr.set(p.attributes.position.array as Float32Array, vOffset * 3);
    if (p.attributes.normal) {
      normArr.set(p.attributes.normal.array as Float32Array, vOffset * 3);
    }
    if (p.attributes.uv) {
      uvArr.set(p.attributes.uv.array as Float32Array, vOffset * 2);
    }
    vOffset += count;
    p.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normArr, 3));
  merged.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));
  merged.computeBoundingSphere();
  return merged;
}

function FallingPhysicsTile({ tile }: { tile: ArenaTile }) {
  const [active, setActive] = useState(true);
  const geom = useMemo(() => buildTrapezoidTileGeometry(tile, false), [tile]);

  useEffect(() => {
    const t = setTimeout(() => setActive(false), 3600);
    return () => {
      clearTimeout(t);
    };
  }, []);

  useEffect(() => {
    return () => geom.dispose();
  }, [geom]);

  if (!active) return null;

  return (
    <RigidBody
      type="dynamic"
      position={[tile.x, -0.02, tile.z]}
      linearVelocity={[tile.impulse[0] * 1.2, tile.impulse[1] * 0.7, tile.impulse[2] * 1.2]}
      angularVelocity={[tile.torque[0] * 1.1, tile.torque[1] * 0.8, tile.torque[2] * 1.1]}
      restitution={0.35}
      friction={0.5}
      colliders={false}
    >
      <CuboidCollider
        args={[Math.max(0.45, tile.width * 0.35), 0.18, Math.max(0.45, tile.depth * 0.35)]}
        rotation={[0, tile.rotationY, 0]}
      />
      <mesh geometry={geom}>
        <meshStandardMaterial
          color="#1e3a8a"
          emissive="#ef4444"
          emissiveIntensity={0.42}
          roughness={0.5}
          metalness={0.28}
        />
      </mesh>
    </RigidBody>
  );
}

/**
 * Precision Trapezoidal MMA Octagon Floor + Rapier Physics:
 * - Zero rectangular corner overhangs: every tile is an exact beveled trapezoidal/wedge octagon sector.
 * - Solid gapless octagonal under-deck + exact 4-cuboid octagonal Rapier collider covering 100% of intact floor.
 * - Outermost ring about to drop pulses subtly to warn players where the floor will collapse next.
 */
export function OctagonFloor({ seed, roundNumber }: OctagonFloorProps) {
  const warningMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const matTexture = useMemo(() => createTacticalMatTexture(), []);
  const tiles: ArenaTile[] = useMemo(() => generateArenaTiles(seed), [seed]);

  const { stableGeom, warningGeom, fallingTiles } = useMemo(() => {
    const stable: ArenaTile[] = [];
    const warning: ArenaTile[] = [];
    const falling: ArenaTile[] = [];

    for (const tile of tiles) {
      if (tile.dropRound > roundNumber) {
        if (tile.dropRound === roundNumber + 1) {
          warning.push(tile);
        } else {
          stable.push(tile);
        }
      } else if (tile.dropRound === roundNumber) {
        falling.push(tile);
      }
    }

    return {
      stableGeom: mergeTileGeometries(stable),
      warningGeom: mergeTileGeometries(warning),
      fallingTiles: falling,
    };
  }, [tiles, roundNumber]);

  useEffect(() => {
    return () => {
      stableGeom?.dispose();
      warningGeom?.dispose();
    };
  }, [stableGeom, warningGeom]);

  useFrame((state) => {
    if (warningMatRef.current) {
      const pulse = 0.22 + (Math.sin(state.clock.elapsedTime * 3.4) * 0.5 + 0.5) * 0.35;
      warningMatRef.current.emissiveIntensity = pulse;
    }
  });

  const rings = GAME_CONSTANTS.ARENA_RINGS;
  const ringStep = GAME_CONSTANTS.ARENA_OUTER_RADIUS / rings;
  const remainingRings = Math.max(1, rings - Math.min(rings - 1, Math.max(0, roundNumber - 1)));
  const activeRadius = getActiveRadiusForRound(roundNumber);

  // On Round 1, extend solid under-deck flush under the outer MMA cage skirt (+0.65) so zero perimeter gap exists
  const visualDeckRadius = roundNumber <= 1 ? activeRadius + 0.65 : activeRadius;
  const colliderRadius = roundNumber <= 1 ? activeRadius + 0.65 : activeRadius;
  const apothem = colliderRadius * Math.cos(Math.PI / 8);
  const halfSide = colliderRadius * Math.sin(Math.PI / 8);

  return (
    <group name="octagon-segmented-floor">
      {/* Exact 100%-coverage Octagonal Rapier floor collider (union of 4 rotated cuboids = exact regular octagon, zero gaps!) */}
      <RigidBody
        type="fixed"
        position={[0, -0.18, 0]}
        restitution={0.42}
        friction={0.6}
        colliders={false}
      >
        {[0, 1, 2, 3].map((k) => (
          <CuboidCollider
            key={`oct-col-${k}`}
            args={[halfSide, 0.18, apothem]}
            rotation={[0, (k * Math.PI) / 4, 0]}
          />
        ))}
      </RigidBody>

      {/* Fixed Rapier collider at the bottom of the deep abyss pit (-54y) */}
      <RigidBody type="fixed" position={[0, -54.2, 0]} restitution={0.32} friction={0.7}>
        <CylinderCollider args={[0.4, 52]} />
      </RigidBody>

      {/* Seamless dark carbon-neon octagonal under-deck sealing all panel seams & cage border */}
      <mesh
        position={[0, -0.21, 0]}
        rotation={[0, OCTAGON_ROTATION_OFFSET, 0]}
        receiveShadow
      >
        <cylinderGeometry args={[visualDeckRadius, visualDeckRadius, 0.36, 8]} />
        <meshStandardMaterial
          color="#17233b"
          emissive="#0ea5e9"
          emissiveIntensity={0.12}
          roughness={0.7}
          metalness={0.25}
        />
      </mesh>

      {/* Stable inner trapezoidal MMA mat tiles (1 merged draw call) */}
      {stableGeom && (
        <mesh geometry={stableGeom} receiveShadow>
          <meshStandardMaterial
            map={matTexture}
            color="#4b5568"
            roughness={0.58}
            metalness={0.16}
          />
        </mesh>
      )}

      {/* Outermost next-to-drop ring trapezoidal tiles with subtle pulsing blue-amber warning glow (1 draw call) */}
      {warningGeom && (
        <mesh geometry={warningGeom} receiveShadow>
          <meshStandardMaterial
            ref={warningMatRef}
            map={matTexture}
            color="#3e4c69"
            emissive="#2563eb"
            emissiveIntensity={0.3}
            roughness={0.52}
            metalness={0.22}
          />
        </mesh>
      )}

      {/* Glowing concentric octagonal ring dividers */}
      {Array.from({ length: remainingRings }, (_, idx) => {
        const r = (idx + 1) * ringStep;
        const isOuterEdge = idx === remainingRings - 1;
        return (
          <mesh
            key={`ring-line-${idx}`}
            position={[0, 0.004, 0]}
            rotation={[-Math.PI / 2, 0, OCTAGON_ROTATION_OFFSET]}
          >
            <ringGeometry
              args={[Math.max(0.2, r - (isOuterEdge ? 0.16 : 0.07)), r, 8]}
            />
            <meshBasicMaterial
              color={isOuterEdge && roundNumber > 1 ? '#ff2a6d' : '#38bdf8'}
              transparent
              opacity={isOuterEdge ? 0.85 : 0.38}
              toneMapped={false}
            />
          </mesh>
        );
      })}

      {/* Center tactical octagon emblem */}
      <mesh position={[0, 0.006, 0]} rotation={[-Math.PI / 2, 0, OCTAGON_ROTATION_OFFSET]}>
        <ringGeometry args={[1.65, 1.88, 8]} />
        <meshBasicMaterial color="#00e5ff" toneMapped={false} />
      </mesh>
      <mesh position={[0, 0.006, 0]} rotation={[-Math.PI / 2, 0, OCTAGON_ROTATION_OFFSET]}>
        <ringGeometry args={[0.42, 0.56, 8]} />
        <meshBasicMaterial color="#38bdf8" transparent opacity={0.75} toneMapped={false} />
      </mesh>

      {/* Rapier dynamic falling trapezoidal tiles for the detaching ring */}
      {fallingTiles.map((tile) => (
        <FallingPhysicsTile key={`fall-${seed}-${roundNumber}-${tile.id}`} tile={tile} />
      ))}
    </group>
  );
}
