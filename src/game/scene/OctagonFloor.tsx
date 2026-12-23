'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { RigidBody, CuboidCollider, CylinderCollider } from '@react-three/rapier';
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

const dummy = new THREE.Object3D();
const tmpColor = new THREE.Color();

function FallingPhysicsTile({ tile }: { tile: ArenaTile }) {
  const [active, setActive] = useState(true);

  // Stop simulating fallen tiles after 3.6s (already deep below the pit) to keep mobile 60fps
  useEffect(() => {
    const t = setTimeout(() => setActive(false), 3600);
    return () => clearTimeout(t);
  }, []);

  if (!active) return null;

  return (
    <RigidBody
      type="dynamic"
      position={[tile.x, -0.18, tile.z]}
      rotation={[0, tile.rotationY, 0]}
      linearVelocity={[tile.impulse[0] * 1.15, tile.impulse[1] * 0.65, tile.impulse[2] * 1.15]}
      angularVelocity={[tile.torque[0] * 1.1, tile.torque[1] * 0.8, tile.torque[2] * 1.1]}
      restitution={0.35}
      friction={0.5}
      colliders={false}
    >
      <CuboidCollider args={[tile.width * 0.48, 0.18, tile.depth * 0.48]} />
      <mesh>
        <boxGeometry args={[tile.width, 0.36, tile.depth]} />
        <meshStandardMaterial
          color="#243866"
          emissive="#1d4ed8"
          emissiveIntensity={0.35}
          roughness={0.55}
          metalness={0.22}
        />
      </mesh>
    </RigidBody>
  );
}

/**
 * Hybrid InstancedMesh + Rapier Physics octagonal floor:
 * - Intact tiles render in 1 InstancedMesh draw call + 1 fixed Rapier floor collider.
 * - Tiles detaching on the current round spawn as real Rapier dynamic rigid bodies
 *   with deterministic server-seeded velocities so they fall, rotate, and collide identically for all players.
 */
export function OctagonFloor({ seed, roundNumber }: OctagonFloorProps) {
  const meshRef = useRef<THREE.InstancedMesh>(null);

  const tiles: ArenaTile[] = useMemo(() => generateArenaTiles(seed), [seed]);

  const { intactTiles, fallingTiles } = useMemo(() => {
    const intact: ArenaTile[] = [];
    const falling: ArenaTile[] = [];

    for (const tile of tiles) {
      if (tile.dropRound > roundNumber) {
        intact.push(tile);
      } else if (tile.dropRound === roundNumber) {
        // Only simulate active falling ring with Rapier (keeps mobile 60fps smooth)
        falling.push(tile);
      }
    }
    return { intactTiles: intact, fallingTiles: falling };
  }, [tiles, roundNumber]);

  useEffect(() => {
    const mesh = meshRef.current;
    if (!mesh) return;

    for (let i = 0; i < intactTiles.length; i++) {
      const tile = intactTiles[i];
      dummy.position.set(tile.x, -0.18, tile.z);
      dummy.rotation.set(0, tile.rotationY, 0);
      dummy.scale.set(tile.width, 0.36, tile.depth);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);

      const isDroppingNext = tile.dropRound === roundNumber + 1;
      if (tile.ring === 0) {
        tmpColor.set('#475061');
      } else if (isDroppingNext) {
        tmpColor.set('#375494');
      } else if (tile.ring % 2 === 0) {
        tmpColor.set('#4a5260');
      } else {
        tmpColor.set('#404754');
      }
      mesh.setColorAt(i, tmpColor);
    }

    mesh.count = intactTiles.length;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) {
      mesh.instanceColor.needsUpdate = true;
    }
  }, [intactTiles, roundNumber]);

  const activeRadius = getActiveRadiusForRound(roundNumber);
  // On Round 1, extend solid deck flush under the outer MMA cage skirt (+0.65) so zero perimeter gap exists
  const visualDeckRadius = roundNumber <= 1 ? activeRadius + 0.65 : activeRadius;
  const colliderRadius = roundNumber <= 1 ? activeRadius + 0.65 : activeRadius;
  const apothem = colliderRadius * Math.cos(Math.PI / 8);
  const halfSide = colliderRadius * Math.sin(Math.PI / 8);

  return (
    <group name="octagon-segmented-floor">
      {/* Exact 100%-coverage Octagonal Rapier floor collider (union of 4 rotated cuboids = exact regular octagon, zero corner/edge gaps!) */}
      <RigidBody type="fixed" position={[0, -0.18, 0]} restitution={0.42} friction={0.6} colliders={false}>
        {[0, 1, 2, 3].map((k) => (
          <CuboidCollider
            key={`oct-col-${k}`}
            args={[halfSide, 0.18, apothem]}
            rotation={[0, (k * Math.PI) / 4, 0]}
          />
        ))}
      </RigidBody>

      {/* Solid seamless octagonal deck sealing 100% of the intact floor (zero gaps where floor exists!) */}
      <mesh
        position={[0, -0.19, 0]}
        rotation={[0, OCTAGON_ROTATION_OFFSET, 0]}
        receiveShadow
      >
        <cylinderGeometry args={[visualDeckRadius, visualDeckRadius, 0.35, 8]} />
        <meshStandardMaterial color="#3c4452" roughness={0.64} metalness={0.14} />
      </mesh>

      {/* Glowing danger rim border along the outer edge of the currently intact floor (Round 2+) */}
      {roundNumber > 1 && (
        <mesh
          position={[0, 0.006, 0]}
          rotation={[-Math.PI / 2, 0, OCTAGON_ROTATION_OFFSET]}
        >
          <ringGeometry args={[Math.max(0.5, activeRadius - 0.28), activeRadius, 8]} />
          <meshBasicMaterial color="#ff2a6d" toneMapped={false} />
        </mesh>
      )}

      {/* Fixed Rapier collider at the bottom of the deep abyss pit (-54y) so falling ragdolls smash & rest down below */}
      <RigidBody type="fixed" position={[0, -54.2, 0]} restitution={0.32} friction={0.7}>
        <CylinderCollider args={[0.4, 52]} />
      </RigidBody>

      {/* Single draw-call InstancedMesh for all intact tiles */}
      <instancedMesh
        ref={meshRef}
        args={[undefined, undefined, tiles.length]}
        receiveShadow
        castShadow
      >
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial roughness={0.62} metalness={0.14} />
      </instancedMesh>

      {/* Rapier dynamic falling tiles for the detaching ring */}
      {fallingTiles.map((tile) => (
        <FallingPhysicsTile key={`fall-${seed}-${roundNumber}-${tile.id}`} tile={tile} />
      ))}

      {/* Center octagon emblem disc (always intact) */}
      <mesh position={[0, 0.005, 0]} rotation={[-Math.PI / 2, 0, Math.PI / 8]} receiveShadow>
        <ringGeometry args={[1.45, 1.65, 8]} />
        <meshStandardMaterial
          color="#00e5ff"
          emissive="#00e5ff"
          emissiveIntensity={0.85}
          toneMapped={false}
        />
      </mesh>
    </group>
  );
}
