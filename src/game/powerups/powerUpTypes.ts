import { createPrng, seededRange } from '@/game/math/prng';
import { clampPointToOctagon, isPointInsideOctagon } from '@/game/math/raycast';

export type PowerUpType =
  | 'shield'
  | 'double_laser'
  | 'ricochet'
  | 'radar'
  | 'overcharge';

export interface ArenaPowerUp {
  id: string;
  type: PowerUpType;
  x: number;
  z: number;
  radius: number;
  collectedBy?: string[];
}

export interface PlayerPowerState {
  hasShield: boolean;
  activeBuff: Exclude<PowerUpType, 'shield'> | null;
}

export interface PowerUpMeta {
  type: PowerUpType;
  label: string;
  shortLabel: string;
  description: string;
  color: string;
  icon: string;
}

export const POWERUP_CATALOG: Record<PowerUpType, PowerUpMeta> = {
  shield: {
    type: 'shield',
    label: 'Escudo Extra',
    shortLabel: 'ESCUDO',
    description: 'Resiste 1 impacto láser letal y te deja con 1 última vida.',
    color: '#38BDF8',
    icon: '🛡️',
  },
  double_laser: {
    type: 'double_laser',
    label: 'Doble Láser',
    shortLabel: 'DOBLE LÁSER',
    description: 'En la próxima ronda disparás 2 láseres a la vez en abanico.',
    color: '#F43F5E',
    icon: '⚔️',
  },
  ricochet: {
    type: 'ricochet',
    label: 'Láser Rebote',
    shortLabel: 'REBOTE',
    description: 'En la próxima ronda tu láser rebota contra la pared del octógono.',
    color: '#10B981',
    icon: '🪩',
  },
  radar: {
    type: 'radar',
    label: 'Radar Térmico',
    shortLabel: 'RADAR',
    description: 'Revela la posición real de los rivales ocultos durante HIDE.',
    color: '#FACC15',
    icon: '📡',
  },
  overcharge: {
    type: 'overcharge',
    label: 'Sobrecarga Plasma',
    shortLabel: 'SOBRECARGA',
    description: '+45% velocidad al ocultarte y un Mega-Láser el doble de ancho.',
    color: '#A855F7',
    icon: '⚡',
  },
};

const ALL_POWERUP_TYPES: PowerUpType[] = [
  'shield',
  'double_laser',
  'ricochet',
  'radar',
  'overcharge',
];

/**
 * Deterministically spawns 3 floating power-ups (2 on tiny late-game rings)
 * at random well-separated positions inside the active octagonal floor.
 */
export function generateRoundPowerUps(
  roundNumber: number,
  activeRadius: number,
  seed: number
): ArenaPowerUp[] {
  const rng = createPrng(seed + roundNumber * 7919);
  const count = activeRadius <= 14 ? 2 : 3;
  const result: ArenaPowerUp[] = [];

  // Shuffle types deterministically so a round spawns varied power-ups
  const pool = [...ALL_POWERUP_TYPES];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = pool[i];
    pool[i] = pool[j];
    pool[j] = tmp;
  }

  for (let i = 0; i < count; i++) {
    const type = pool[i % pool.length];
    let bestX = 0;
    let bestZ = 0;

    // Pick a genuinely uniform random 2D position anywhere inside the active octagon
    const safeR = Math.max(1.6, activeRadius - 1.6);
    for (let attempt = 0; attempt < 24; attempt++) {
      const rx = seededRange(rng, -safeR, safeR);
      const rz = seededRange(rng, -safeR, safeR);
      if (!isPointInsideOctagon(rx, rz, safeR)) continue;

      const clamped = clampPointToOctagon(rx, rz, activeRadius, 1.5);
      const tooClose = result.some(
        (other) =>
          Math.hypot(other.x - clamped.x, other.z - clamped.z) <
          Math.max(3.2, activeRadius * 0.25)
      );
      bestX = clamped.x;
      bestZ = clamped.z;
      if (!tooClose) break;
    }

    result.push({
      id: `pu-r${roundNumber}-${i}`,
      type,
      x: bestX,
      z: bestZ,
      radius: 1.15,
    });
  }

  return result;
}
