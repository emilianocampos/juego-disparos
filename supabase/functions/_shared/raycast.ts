export interface PlayerLockInput {
  userId: string;
  x: number;
  z: number;
  angle: number;
}

export const ARENA_OUTER_RADIUS = 48;
export const ARENA_RINGS = 5;
export const OCTAGON_ROTATION_OFFSET = Math.PI / 8;

export function getActiveRadiusForRound(roundNumber: number): number {
  const maxDrops = ARENA_RINGS - 1;
  const droppedRings = Math.max(0, Math.min(maxDrops, roundNumber - 1));
  const remainingRings = ARENA_RINGS - droppedRings;
  return (ARENA_OUTER_RADIUS / ARENA_RINGS) * remainingRings;
}

export function isPointInsideOctagon(
  x: number,
  z: number,
  circumradius: number
): boolean {
  const apothem = circumradius * Math.cos(Math.PI / 8);
  for (let i = 0; i < 8; i++) {
    const normalAngle = OCTAGON_ROTATION_OFFSET + (i * Math.PI) / 4 + Math.PI / 8;
    const proj = x * Math.cos(normalAngle) + z * Math.sin(normalAngle);
    if (proj > apothem + 0.15) {
      return false;
    }
  }
  return true;
}

export function generateSpawnPositions(
  userIds: string[],
  activeRadius: number,
  seed: number
): Record<string, { x: number; z: number; angle: number }> {
  const spawnRing = Math.max(1.4, activeRadius * 0.62);
  const baseAngle = ((seed % 360) * Math.PI) / 180;
  const result: Record<string, { x: number; z: number; angle: number }> = {};

  userIds.forEach((id, idx) => {
    const theta = baseAngle + (idx * Math.PI * 2) / userIds.length;
    const x = Math.cos(theta) * spawnRing;
    const z = Math.sin(theta) * spawnRing;
    result[id] = { x, z, angle: Math.atan2(-z, -x) };
  });

  return result;
}

export function resolveRoundHits(
  locks: PlayerLockInput[],
  hitboxRadius = 0.65,
  maxRange = 160
) {
  const eliminatedSet = new Set<string>();
  const killsByShooter: Record<string, string[]> = {};
  const hits: Array<{ shooterId: string; targetId: string; distance: number }> = [];
  const accuracyByShooter: Record<string, number> = {};

  for (const shooter of locks) {
    killsByShooter[shooter.userId] = [];
    let bestAngleError = Math.PI;
    const dx = Math.cos(shooter.angle);
    const dz = Math.sin(shooter.angle);

    for (const target of locks) {
      if (target.userId === shooter.userId) continue;
      const fx = target.x - shooter.x;
      const fz = target.z - shooter.z;
      const distToCenter = Math.hypot(fx, fz);

      const angleError =
        distToCenter > 1e-6
          ? Math.acos(Math.max(-1, Math.min(1, (fx * dx + fz * dz) / distToCenter)))
          : 0;
      if (angleError < bestAngleError) bestAngleError = angleError;

      const t = fx * dx + fz * dz;
      if (t < 0 && distToCenter > hitboxRadius) continue;

      const clampedT = Math.max(0, Math.min(maxRange, t));
      const closestX = shooter.x + dx * clampedT;
      const closestZ = shooter.z + dz * clampedT;
      const closestApproach = Math.hypot(target.x - closestX, target.z - closestZ);

      if (closestApproach <= hitboxRadius) {
        const halfChord = Math.sqrt(
          Math.max(0, hitboxRadius * hitboxRadius - closestApproach * closestApproach)
        );
        const hitDist = Math.max(0, t - halfChord);
        if (hitDist <= maxRange) {
          eliminatedSet.add(target.userId);
          killsByShooter[shooter.userId].push(target.userId);
          hits.push({ shooterId: shooter.userId, targetId: target.userId, distance: hitDist });
        }
      }
    }

    accuracyByShooter[shooter.userId] = bestAngleError;
  }

  return {
    eliminatedIds: Array.from(eliminatedSet),
    killsByShooter,
    hits,
    accuracyByShooter,
  };
}
