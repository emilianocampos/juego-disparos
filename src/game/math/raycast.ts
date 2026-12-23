export interface Vec2 {
  x: number;
  z: number;
}

export interface PlayerLockInput {
  userId: string;
  x: number;
  z: number;
  angle: number; // radians; dir = (cos(angle), sin(angle)) in XZ plane
}

export interface RayHitResult {
  hit: boolean;
  distance: number | null;
  closestApproach: number;
  angleErrorRad: number;
}

export interface RoundResolution {
  eliminatedIds: string[];
  killsByShooter: Record<string, string[]>;
  hits: Array<{
    shooterId: string;
    targetId: string;
    distance: number;
  }>;
  accuracyByShooter: Record<string, number>; // smallest angle error in radians toward any rival
}

/**
 * Ray-vs-circle intersection in the 2D XZ plane.
 * Ray starts at `origin` in direction `(cos(angle), sin(angle))` up to `maxRange`.
 */
export function rayCircleIntersection(
  origin: Vec2,
  angle: number,
  target: Vec2,
  radius: number,
  maxRange = 160
): RayHitResult {
  const dx = Math.cos(angle);
  const dz = Math.sin(angle);

  const fx = target.x - origin.x;
  const fz = target.z - origin.z;
  const distToCenter = Math.hypot(fx, fz);

  // Angle error between ray direction and vector to target
  let angleErrorRad = Math.PI;
  if (distToCenter > 1e-6) {
    const dot = Math.max(-1, Math.min(1, (fx * dx + fz * dz) / distToCenter));
    angleErrorRad = Math.acos(dot);
  } else {
    angleErrorRad = 0;
  }

  // Projection along the ray
  const t = fx * dx + fz * dz;

  // Target is behind shooter (unless overlapping shooter center)
  if (t < 0 && distToCenter > radius) {
    return {
      hit: false,
      distance: null,
      closestApproach: distToCenter,
      angleErrorRad,
    };
  }

  const clampedT = Math.max(0, Math.min(maxRange, t));
  const closestX = origin.x + dx * clampedT;
  const closestZ = origin.z + dz * clampedT;
  const closestApproach = Math.hypot(target.x - closestX, target.z - closestZ);

  if (closestApproach <= radius) {
    const halfChord = Math.sqrt(Math.max(0, radius * radius - closestApproach * closestApproach));
    const hitDist = Math.max(0, t - halfChord);
    if (hitDist <= maxRange) {
      return {
        hit: true,
        distance: hitDist,
        closestApproach,
        angleErrorRad,
      };
    }
  }

  return {
    hit: false,
    distance: null,
    closestApproach,
    angleErrorRad,
  };
}

/**
 * Resolves all simultaneous laser shots in a round.
 * A laser penetrates through players so multi-kills and mutual eliminations are possible.
 */
export function resolveRoundHits(
  locks: PlayerLockInput[],
  hitboxRadius: number,
  maxRange = 160
): RoundResolution {
  const eliminatedSet = new Set<string>();
  const killsByShooter: Record<string, string[]> = {};
  const hits: RoundResolution['hits'] = [];
  const accuracyByShooter: Record<string, number> = {};

  for (const shooter of locks) {
    killsByShooter[shooter.userId] = [];
    let bestAngleError = Math.PI;

    for (const target of locks) {
      if (target.userId === shooter.userId) continue;

      const res = rayCircleIntersection(
        { x: shooter.x, z: shooter.z },
        shooter.angle,
        { x: target.x, z: target.z },
        hitboxRadius,
        maxRange
      );

      if (res.angleErrorRad < bestAngleError) {
        bestAngleError = res.angleErrorRad;
      }

      if (res.hit && res.distance !== null) {
        eliminatedSet.add(target.userId);
        killsByShooter[shooter.userId].push(target.userId);
        hits.push({
          shooterId: shooter.userId,
          targetId: target.userId,
          distance: res.distance,
        });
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

/**
 * Checks whether point (x, z) lies inside a regular octagon of circumradius `radius`
 * rotated by `rotationOffset` (default Math.PI / 8 so flat edges align with cardinal axes like an MMA cage).
 */
export function isPointInsideOctagon(
  x: number,
  z: number,
  circumradius: number,
  rotationOffset = Math.PI / 8
): boolean {
  const apothem = circumradius * Math.cos(Math.PI / 8);
  for (let i = 0; i < 8; i++) {
    const normalAngle = rotationOffset + (i * Math.PI) / 4 + Math.PI / 8;
    const proj = x * Math.cos(normalAngle) + z * Math.sin(normalAngle);
    if (proj > apothem + 1e-4) {
      return false;
    }
  }
  return true;
}

/**
 * Clamps a 2D point inside the regular octagon of given circumradius (with optional margin).
 */
export function clampPointToOctagon(
  x: number,
  z: number,
  circumradius: number,
  margin = 0.65,
  rotationOffset = Math.PI / 8
): Vec2 {
  const safeRadius = Math.max(1.2, circumradius - margin);
  const apothem = safeRadius * Math.cos(Math.PI / 8);
  let cx = x;
  let cz = z;

  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < 8; i++) {
      const normalAngle = rotationOffset + (i * Math.PI) / 4 + Math.PI / 8;
      const nx = Math.cos(normalAngle);
      const nz = Math.sin(normalAngle);
      const proj = cx * nx + cz * nz;
      if (proj > apothem) {
        const excess = proj - apothem;
        cx -= nx * excess;
        cz -= nz * excess;
      }
    }
  }

  return { x: cx, z: cz };
}
