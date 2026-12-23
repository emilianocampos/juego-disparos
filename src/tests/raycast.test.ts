import { describe, it, expect } from 'vitest';
import {
  rayCircleIntersection,
  resolveRoundHits,
  isPointInsideOctagon,
  clampPointToOctagon,
  computeOctagonRayBounce,
  DOUBLE_LASER_SPREAD_RAD,
} from '@/game/math/raycast';
import { generateRoundPowerUps } from '@/game/powerups/powerUpTypes';

describe('Hit-detection (rayo vs círculo)', () => {
  it('detecta impacto directo al centro del rival', () => {
    const res = rayCircleIntersection({ x: 0, z: 0 }, 0, { x: 5, z: 0 }, 0.65);
    expect(res.hit).toBe(true);
    expect(res.distance).toBeCloseTo(4.35, 2);
    expect(res.angleErrorRad).toBeCloseTo(0, 5);
  });

  it('detecta impacto rozando el borde de la hitbox', () => {
    const res = rayCircleIntersection({ x: 0, z: 0 }, 0, { x: 5, z: 0.64 }, 0.65);
    expect(res.hit).toBe(true);
  });

  it('no impacta si pasa fuera del radio de hitbox', () => {
    const res = rayCircleIntersection({ x: 0, z: 0 }, 0, { x: 5, z: 0.7 }, 0.65);
    expect(res.hit).toBe(false);
    expect(res.distance).toBeNull();
  });

  it('no impacta a un rival que está detrás del tirador', () => {
    const res = rayCircleIntersection({ x: 0, z: 0 }, 0, { x: -4, z: 0 }, 0.65);
    expect(res.hit).toBe(false);
    expect(res.angleErrorRad).toBeCloseTo(Math.PI, 4);
  });

  it('resuelve eliminación doble en la misma trayectoria y muerte mutua', () => {
    const resolution = resolveRoundHits(
      [
        { userId: 'p1', x: 0, z: 0, angle: 0 },
        { userId: 'p2', x: 4, z: 0, angle: Math.PI },
        { userId: 'p3', x: 8, z: 0.1, angle: Math.PI / 2 },
      ],
      0.65
    );

    expect(resolution.killsByShooter['p1']).toEqual(['p2', 'p3']);
    expect(resolution.killsByShooter['p2']).toEqual(['p1']);
    expect(resolution.killsByShooter['p3']).toEqual([]);
    expect(resolution.eliminatedIds.sort()).toEqual(['p1', 'p2', 'p3']);
  });

  it('mantiene posiciones válidas dentro del octógono', () => {
    expect(isPointInsideOctagon(0, 0, 12)).toBe(true);
    expect(isPointInsideOctagon(13, 0, 12)).toBe(false);

    const clamped = clampPointToOctagon(20, 15, 12, 0.65);
    expect(isPointInsideOctagon(clamped.x, clamped.z, 12)).toBe(true);
  });

  it('dispararle a un Escudo flotante lo activa y evita morir dejando 1 última vida', () => {
    const resolution = resolveRoundHits(
      [
        // p1 shoots right at the floating shield orb at (6, 0)
        { userId: 'p1', x: 0, z: 0, angle: 0, hasShield: false },
        // p2 shoots directly at p1 from (0, 8)
        { userId: 'p2', x: 0, z: 8, angle: -Math.PI / 2, hasShield: false },
      ],
      0.65,
      160,
      {
        powerUps: [{ id: 'pu-1', type: 'shield', x: 6, z: 0, radius: 1.15 }],
      }
    );

    expect(resolution.collectedPowerUps).toEqual([
      { powerUpId: 'pu-1', type: 'shield', userId: 'p1' },
    ]);
    // p1 survives thanks to the shield!
    expect(resolution.eliminatedIds).toEqual([]);
    expect(resolution.shieldBrokenIds).toEqual(['p1']);
  });

  it('potenciador Doble Láser impacta a dos rivales abiertos en abanico', () => {
    const dist = 10;
    const zTop = Math.sin(DOUBLE_LASER_SPREAD_RAD) * dist;
    const xTop = Math.cos(DOUBLE_LASER_SPREAD_RAD) * dist;

    const resolution = resolveRoundHits(
      [
        { userId: 'p1', x: 0, z: 0, angle: 0, activeBuff: 'double_laser' },
        { userId: 'p2', x: xTop, z: zTop, angle: Math.PI / 2 },
        { userId: 'p3', x: xTop, z: -zTop, angle: Math.PI / 2 },
      ],
      0.65
    );

    expect(resolution.eliminatedIds.sort()).toEqual(['p2', 'p3']);
  });

  it('potenciador Láser Rebote refleja en la pared del octógono e impacta en el rebote', () => {
    const bounce = computeOctagonRayBounce({ x: 0, z: -10 }, 0.35, 24);
    expect(bounce).not.toBeNull();
    if (!bounce) return;

    const targetX = bounce.hitX + Math.cos(bounce.reflectedAngle) * 8;
    const targetZ = bounce.hitZ + Math.sin(bounce.reflectedAngle) * 8;

    const resolution = resolveRoundHits(
      [
        { userId: 'p1', x: 0, z: -10, angle: 0.35, activeBuff: 'ricochet' },
        { userId: 'p2', x: targetX, z: targetZ, angle: 0 },
      ],
      0.65,
      160,
      { arenaOuterRadius: 24 }
    );

    expect(resolution.eliminatedIds).toEqual(['p2']);
  });

  it('potenciador Sobrecarga ensancha el haz x2.35 alcanzando a rivales que esquivaron por poco', () => {
    const resolution = resolveRoundHits(
      [
        { userId: 'p1', x: 0, z: 0, angle: 0, activeBuff: 'overcharge' },
        { userId: 'p2', x: 10, z: 1.35, angle: Math.PI / 2 },
      ],
      0.65
    );

    expect(resolution.eliminatedIds).toEqual(['p2']);
  });

  it('Radar aparece con ~3% de probabilidad por ronda sin duplicar potenciadores', () => {
    const totalRounds = 5000;
    let radarRounds = 0;

    for (let s = 1; s <= totalRounds; s++) {
      const orbs = generateRoundPowerUps(1, 21, s * 104729);
      const types = orbs.map((o) => o.type);
      expect(new Set(types).size).toBe(types.length);
      if (types.includes('radar')) {
        radarRounds += 1;
      }
    }

    const ratio = radarRounds / totalRounds;
    expect(ratio).toBeGreaterThan(0.02);
    expect(ratio).toBeLessThan(0.04);
  });
});
