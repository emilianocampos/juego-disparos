export interface Vec2 {
  x: number;
  z: number;
}

export type ActiveShotBuff = 'double_laser' | 'ricochet' | 'radar' | 'overcharge' | null;

export interface PlayerLockInput {
  userId: string;
  x: number;
  z: number;
  angle: number; // radians; dir = (cos(angle), sin(angle)) in XZ plane
  hasShield?: boolean;
  activeBuff?: ActiveShotBuff;
}

export interface PowerUpTargetInput {
  id: string;
  type: 'shield' | 'double_laser' | 'ricochet' | 'radar' | 'overcharge';
  x: number;
  z: number;
  radius: number;
}

export interface RayHitResult {
  hit: boolean;
  distance: number | null;
  closestApproach: number;
  angleErrorRad: number;
}

export interface RicochetSegment {
  hitX: number;
  hitZ: number;
  reflectedAngle: number;
  firstLegLength: number;
}

export interface RoundResolution {
  eliminatedIds: string[];
  shieldBrokenIds?: string[];
  collectedPowerUps?: Array<{
    powerUpId: string;
    type: PowerUpTargetInput['type'];
    userId: string;
  }>;
  killsByShooter: Record<string, string[]>;
  hits: Array<{
    shooterId: string;
    targetId: string;
    distance: number;
  }>;
  accuracyByShooter: Record<string, number>; // smallest angle error in radians toward any rival
}

export const DOUBLE_LASER_SPREAD_RAD = 0.14; // ~8 degrees each side (16 deg fan)

/**
 * Computes where a ray starting at `origin` in direction `angle` hits the regular octagon wall
 * of `circumradius` (rotated by `Math.PI / 8`) and returns the reflected bounce angle.
 */
export function computeOctagonRayBounce(
  origin: Vec2,
  angle: number,
  circumradius: number,
  rotationOffset = Math.PI / 8
): RicochetSegment | null {
  const dx = Math.cos(angle);
  const dz = Math.sin(angle);
  const apothem = circumradius * Math.cos(Math.PI / 8);

  let bestT = Infinity;
  let bestNx = 0;
  let bestNz = 0;

  for (let i = 0; i < 8; i++) {
    const normalAngle = rotationOffset + (i * Math.PI) / 4 + Math.PI / 8;
    const nx = Math.cos(normalAngle);
    const nz = Math.sin(normalAngle);
    const denom = dx * nx + dz * nz;
    if (denom > 1e-6) {
      const num = apothem - (origin.x * nx + origin.z * nz);
      const t = num / denom;
      if (t > 0.05 && t < bestT) {
        bestT = t;
        bestNx = nx;
        bestNz = nz;
      }
    }
  }

  if (!Number.isFinite(bestT)) return null;

  const hitX = origin.x + dx * bestT;
  const hitZ = origin.z + dz * bestT;
  // Reflect direction vector across wall inward/outward normal: r = d - 2*(d·n)*n
  const dot = dx * bestNx + dz * bestNz;
  const rx = dx - 2 * dot * bestNx;
  const rz = dz - 2 * dot * bestNz;

  return {
    hitX,
    hitZ,
    reflectedAngle: Math.atan2(rz, rx),
    firstLegLength: bestT,
  };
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

export interface ResolveRoundOptions {
  powerUps?: PowerUpTargetInput[];
  arenaOuterRadius?: number;
}

interface ActiveRaySegment {
  origin: Vec2;
  angle: number;
  maxRange: number;
  radiusMult: number;
}

function buildShooterRaySegments(
  shooter: PlayerLockInput,
  maxRange: number,
  arenaOuterRadius: number
): ActiveRaySegment[] {
  const buff = shooter.activeBuff ?? null;

  if (buff === 'double_laser') {
    return [
      {
        origin: { x: shooter.x, z: shooter.z },
        angle: shooter.angle - DOUBLE_LASER_SPREAD_RAD,
        maxRange,
        radiusMult: 1,
      },
      {
        origin: { x: shooter.x, z: shooter.z },
        angle: shooter.angle + DOUBLE_LASER_SPREAD_RAD,
        maxRange,
        radiusMult: 1,
      },
    ];
  }

  if (buff === 'ricochet') {
    const bounce = computeOctagonRayBounce(
      { x: shooter.x, z: shooter.z },
      shooter.angle,
      arenaOuterRadius
    );
    if (bounce) {
      return [
        {
          origin: { x: shooter.x, z: shooter.z },
          angle: shooter.angle,
          maxRange: bounce.firstLegLength,
          radiusMult: 1,
        },
        {
          origin: { x: bounce.hitX, z: bounce.hitZ },
          angle: bounce.reflectedAngle,
          maxRange: Math.max(40, maxRange - bounce.firstLegLength),
          radiusMult: 1,
        },
      ];
    }
  }

  if (buff === 'overcharge') {
    return [
      {
        origin: { x: shooter.x, z: shooter.z },
        angle: shooter.angle,
        maxRange,
        radiusMult: 2.35,
      },
    ];
  }

  return [
    {
      origin: { x: shooter.x, z: shooter.z },
      angle: shooter.angle,
      maxRange,
      radiusMult: 1,
    },
  ];
}

/**
 * Resolves all simultaneous laser shots AND floating power-up hits in a round.
 * - Lasers penetrate through players & floating power-ups.
 * - Supports active buffs: `double_laser` (2 beams), `ricochet` (cage wall bounce), `overcharge` (2.35x wide beam).
 * - Supports `hasShield`: absorbs lethal laser hits in the round (`shieldBrokenIds`) leaving the player alive with 1 last life!
 */
export function resolveRoundHits(
  locks: PlayerLockInput[],
  hitboxRadius: number,
  maxRange = 160,
  options?: ResolveRoundOptions
): RoundResolution {
  const powerUps = options?.powerUps ?? [];
  const arenaOuterRadius = options?.arenaOuterRadius ?? 48;

  const eliminatedSet = new Set<string>();
  const shieldBrokenSet = new Set<string>();
  const collectedPowerUps: NonNullable<RoundResolution['collectedPowerUps']> = [];
  const killsByShooter: Record<string, string[]> = {};
  const rawHits: RoundResolution['hits'] = [];
  const accuracyByShooter: Record<string, number> = {};

  const effectiveShield = new Map<string, boolean>();
  for (const l of locks) {
    effectiveShield.set(l.userId, Boolean(l.hasShield));
  }

  const segmentsByShooter = new Map<string, ActiveRaySegment[]>();
  for (const shooter of locks) {
    segmentsByShooter.set(
      shooter.userId,
      buildShooterRaySegments(shooter, maxRange, arenaOuterRadius)
    );
  }

  // Pass 1: Detect floating power-ups shot by players' lasers
  for (const shooter of locks) {
    const segments = segmentsByShooter.get(shooter.userId) ?? [];
    for (const pu of powerUps) {
      let hitPu = false;
      for (const seg of segments) {
        const res = rayCircleIntersection(
          seg.origin,
          seg.angle,
          { x: pu.x, z: pu.z },
          pu.radius * (seg.radiusMult > 1 ? 1.25 : 1),
          seg.maxRange
        );
        if (res.hit) {
          hitPu = true;
          break;
        }
      }
      if (hitPu) {
        collectedPowerUps.push({
          powerUpId: pu.id,
          type: pu.type,
          userId: shooter.userId,
        });
        // Shooting a Shield orb activates your shield immediately!
        if (pu.type === 'shield') {
          effectiveShield.set(shooter.userId, true);
        }
      }
    }
  }

  // Pass 2: Detect player-vs-player laser hits across all active ray segments
  for (const shooter of locks) {
    killsByShooter[shooter.userId] = [];
    let bestAngleError = Math.PI;
    const segments = segmentsByShooter.get(shooter.userId) ?? [];

    for (const target of locks) {
      if (target.userId === shooter.userId) continue;

      let hitTarget = false;
      let bestHitDist = Infinity;

      for (const seg of segments) {
        const res = rayCircleIntersection(
          seg.origin,
          seg.angle,
          { x: target.x, z: target.z },
          hitboxRadius * seg.radiusMult,
          seg.maxRange
        );

        if (res.angleErrorRad < bestAngleError) {
          bestAngleError = res.angleErrorRad;
        }

        if (res.hit && res.distance !== null) {
          hitTarget = true;
          if (res.distance < bestHitDist) {
            bestHitDist = res.distance;
          }
        }
      }

      if (hitTarget) {
        rawHits.push({
          shooterId: shooter.userId,
          targetId: target.userId,
          distance: bestHitDist,
        });
      }
    }

    accuracyByShooter[shooter.userId] = bestAngleError;
  }

  // Pass 3: Apply Shield protection ("al ser golpeado por un laser no se muera, le queda 1 ultima vida")
  for (const hit of rawHits) {
    if (effectiveShield.get(hit.targetId)) {
      shieldBrokenSet.add(hit.targetId);
    } else {
      eliminatedSet.add(hit.targetId);
      if (!killsByShooter[hit.shooterId].includes(hit.targetId)) {
        killsByShooter[hit.shooterId].push(hit.targetId);
      }
    }
  }

  return {
    eliminatedIds: Array.from(eliminatedSet),
    shieldBrokenIds: Array.from(shieldBrokenSet),
    collectedPowerUps,
    killsByShooter,
    hits: rawHits,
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
