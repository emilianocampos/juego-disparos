import { describe, it, expect } from 'vitest';
import {
  rayCircleIntersection,
  resolveRoundHits,
  isPointInsideOctagon,
  clampPointToOctagon,
} from '@/game/math/raycast';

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
});
