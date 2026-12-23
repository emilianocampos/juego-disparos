import { GAME_CONSTANTS } from '@/game/constants';
import { createPrng, seededRange } from '@/game/math/prng';

export interface ArenaTile {
  id: number;
  ring: number; // 0 = inner core, 4 = outermost ring
  sector: number; // 0..7 octagon side
  subIndex: number;
  x: number;
  z: number;
  rotationY: number;
  width: number;
  depth: number;
  dropRound: number; // round at which this tile detaches (99 = never drops)
  impulse: [number, number, number];
  torque: [number, number, number];
}

export const OCTAGON_ROTATION_OFFSET = Math.PI / 8;

/**
 * Returns the outer circumradius of the floor that remains intact on `roundNumber`.
 * Ring 4 (outermost) drops after round 1, ring 3 after round 2, ring 2 after round 3, ring 1 after round 4.
 * Ring 0 (center core) always stays intact.
 */
export function getActiveRadiusForRound(roundNumber: number): number {
  const rings = GAME_CONSTANTS.ARENA_RINGS;
  const maxDrops = rings - 1;
  const droppedRings = Math.max(0, Math.min(maxDrops, roundNumber - 1));
  const remainingRings = rings - droppedRings;
  return (GAME_CONSTANTS.ARENA_OUTER_RADIUS / rings) * remainingRings;
}

/**
 * Generates deterministic segmented octagonal tiles arranged in concentric rings.
 * Compatible with InstancedMesh rendering and Rapier physics detachment.
 */
export function generateArenaTiles(seed = 1337): ArenaTile[] {
  const rng = createPrng(seed);
  const tiles: ArenaTile[] = [];
  const rings = GAME_CONSTANTS.ARENA_RINGS;
  const outerRadius = GAME_CONSTANTS.ARENA_OUTER_RADIUS;
  const ringStep = outerRadius / rings;

  let id = 0;

  // Concentric octagonal rings (tightly fitted panels on top of the sealed intact octagon deck)
  for (let ring = 0; ring < rings; ring++) {
    const innerR = ring * ringStep;
    const outerR = (ring + 1) * ringStep;
    const midR = (innerR + outerR) * 0.5;
    const depth = ringStep * 0.98;

    // Outer rings drop first: ring 4 -> drops on round 2, ring 3 -> round 3, ..., ring 0 -> never (99)
    const dropRound = ring === 0 ? 99 : rings - ring + 1;

    // Subdivisions on outer rings for rich tile-breaking look when detaching
    const subsPerSide = ring === 0 ? 1 : ring <= 2 ? 2 : 3;

    for (let side = 0; side < 8; side++) {
      const a0 = OCTAGON_ROTATION_OFFSET + (side * Math.PI) / 4;
      const a1 = OCTAGON_ROTATION_OFFSET + ((side + 1) * Math.PI) / 4;
      const midAngle = (a0 + a1) * 0.5;

      const x0 = Math.cos(a0) * midR;
      const z0 = Math.sin(a0) * midR;
      const x1 = Math.cos(a1) * midR;
      const z1 = Math.sin(a1) * midR;
      const sideLen = Math.hypot(x1 - x0, z1 - z0);
      const tileWidth = (sideLen / subsPerSide) * 0.98;

      for (let sub = 0; sub < subsPerSide; sub++) {
        const frac = (sub + 0.5) / subsPerSide;
        const x = x0 + (x1 - x0) * frac;
        const z = z0 + (z1 - z0) * frac;

        tiles.push({
          id: id++,
          ring,
          sector: side,
          subIndex: sub,
          x,
          z,
          rotationY: -midAngle + Math.PI / 2,
          width: Math.max(0.9, tileWidth),
          depth,
          dropRound,
          impulse: [
            seededRange(rng, -1.8, 1.8) + Math.cos(midAngle) * 1.4,
            seededRange(rng, -3.5, -1.2),
            seededRange(rng, -1.8, 1.8) + Math.sin(midAngle) * 1.4,
          ],
          torque: [
            seededRange(rng, -2.5, 2.5),
            seededRange(rng, -1.5, 1.5),
            seededRange(rng, -2.5, 2.5),
          ],
        });
      }
    }
  }

  return tiles;
}

/**
 * Generates evenly distributed spawn points inside the active octagonal floor.
 */
export function generateSpawnPositions(
  count: number,
  activeRadius: number,
  seed = 42
): Array<{ x: number; z: number; angle: number }> {
  const rng = createPrng(seed);
  const spawnRing = Math.max(1.4, activeRadius * 0.62);
  const baseAngle = rng() * Math.PI * 2;
  const positions: Array<{ x: number; z: number; angle: number }> = [];

  for (let i = 0; i < count; i++) {
    const theta = baseAngle + (i * Math.PI * 2) / count;
    const x = Math.cos(theta) * spawnRing;
    const z = Math.sin(theta) * spawnRing;
    // Face inward toward center
    const angle = Math.atan2(-z, -x);
    positions.push({ x, z, angle });
  }

  return positions;
}
