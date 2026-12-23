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
  /** Local 2D polygon vertices relative to (x, z) for exact trapezoidal/wedge extrusion */
  localPoly: Array<[number, number]>;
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

  // Exact trapezoidal / wedge octagonal segments (zero rectangular overhang!)
  for (let ring = 0; ring < rings; ring++) {
    const innerR = ring === 0 ? 0.25 : ring * ringStep + 0.05;
    const outerR = (ring + 1) * ringStep - 0.05;
    const depth = outerR - innerR;

    // Outer rings drop first: ring 4 -> drops on round 2, ring 3 -> round 3, ..., ring 0 -> never (99)
    const dropRound = ring === 0 ? 99 : rings - ring + 1;
    const subsPerSide = ring === 0 ? 1 : ring <= 2 ? 2 : 3;

    for (let side = 0; side < 8; side++) {
      const a0 = OCTAGON_ROTATION_OFFSET + (side * Math.PI) / 4;
      const a1 = OCTAGON_ROTATION_OFFSET + ((side + 1) * Math.PI) / 4;
      const midAngle = (a0 + a1) * 0.5;

      const ix0 = Math.cos(a0) * innerR;
      const iz0 = Math.sin(a0) * innerR;
      const ix1 = Math.cos(a1) * innerR;
      const iz1 = Math.sin(a1) * innerR;

      const ox0 = Math.cos(a0) * outerR;
      const oz0 = Math.sin(a0) * outerR;
      const ox1 = Math.cos(a1) * outerR;
      const oz1 = Math.sin(a1) * outerR;

      for (let sub = 0; sub < subsPerSide; sub++) {
        // Tiny seam inset between adjacent subdivisions for crisp tactical mat panel lines
        const pad = subsPerSide > 1 ? 0.012 : 0.008;
        const f0 = sub / subsPerSide + pad;
        const f1 = (sub + 1) / subsPerSide - pad;

        const p0x = ix0 + (ix1 - ix0) * f0;
        const p0z = iz0 + (iz1 - iz0) * f0;
        const p1x = ix0 + (ix1 - ix0) * f1;
        const p1z = iz0 + (iz1 - iz0) * f1;
        const p2x = ox0 + (ox1 - ox0) * f1;
        const p2z = oz0 + (oz1 - oz0) * f1;
        const p3x = ox0 + (ox1 - ox0) * f0;
        const p3z = oz0 + (oz1 - oz0) * f0;

        const cx = (p0x + p1x + p2x + p3x) * 0.25;
        const cz = (p0z + p1z + p2z + p3z) * 0.25;
        const outerWidth = Math.hypot(p2x - p3x, p2z - p3z);

        tiles.push({
          id: id++,
          ring,
          sector: side,
          subIndex: sub,
          x: cx,
          z: cz,
          rotationY: -midAngle + Math.PI / 2,
          width: Math.max(0.9, outerWidth),
          depth: Math.max(0.9, depth),
          localPoly: [
            [p0x - cx, p0z - cz],
            [p1x - cx, p1z - cz],
            [p2x - cx, p2z - cz],
            [p3x - cx, p3z - cz],
          ],
          dropRound,
          impulse: [
            seededRange(rng, -1.8, 1.8) + Math.cos(midAngle) * 2.2,
            seededRange(rng, -3.8, -1.4),
            seededRange(rng, -1.8, 1.8) + Math.sin(midAngle) * 2.2,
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
