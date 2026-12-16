import { describe, it, expect } from 'vitest';
import {
  calculateRankedMatchOutcome,
  evaluateDiamanteRojoCutoff,
  assignInitialRankFromMmr,
} from '@/game/rules/rankedCalculator';

const neutralPerf = {
  kills: 1,
  roundsSurvived: 2,
  avgRoundsSurvived: 2,
  readingAccuracy: 0.5,
  afkOrNoAimDeaths: 0,
};

describe('Sistema Ranked (fórmula LP, MMR, ascensos, escudos y Diamante Rojo)', () => {
  it('1° lugar contra rivales mucho más fuertes suma más LP y sube MMR (tope +40)', () => {
    const res = calculateRankedMatchOutcome({
      userId: 'u1',
      placement: 1,
      totalPlayers: 6,
      playerMmr: 1000,
      roomAvgMmr: 1450,
      tier: 'plata',
      division: 2,
      lp: 20,
      placementGamesLeft: 0,
      demotionShieldGames: 0,
      abandonCount: 0,
      abandoned: false,
      performance: {
        kills: 4,
        roundsSurvived: 5,
        avgRoundsSurvived: 2.5,
        readingAccuracy: 0.9,
        afkOrNoAimDeaths: 0,
      },
    });

    expect(res.mmrMultiplier).toBe(1.3);
    expect(res.lpDelta).toBe(40); // capped at +40
    expect(res.mmrAfter).toBeGreaterThan(res.mmrBefore + 25);
  });

  it('último lugar contra rivales más débiles pierde más LP (tope -35)', () => {
    const res = calculateRankedMatchOutcome({
      userId: 'u2',
      placement: 6,
      totalPlayers: 6,
      playerMmr: 1500,
      roomAvgMmr: 1050,
      tier: 'oro',
      division: 2,
      lp: 60,
      placementGamesLeft: 0,
      demotionShieldGames: 0,
      abandonCount: 0,
      abandoned: false,
      performance: {
        kills: 0,
        roundsSurvived: 0,
        avgRoundsSurvived: 2.5,
        readingAccuracy: 0.1,
        afkOrNoAimDeaths: 1,
      },
    });

    expect(res.mmrMultiplier).toBe(1.3);
    expect(res.lpDelta).toBe(-35); // capped at -35
    expect(res.lpAfter).toBe(25);
  });

  it('empates de posición usan el promedio y devuelven puntaje intermedio', () => {
    // 4 jugadores, 2 empatan en puesto 2.5
    const res = calculateRankedMatchOutcome({
      userId: 'u3',
      placement: 2.5,
      totalPlayers: 4,
      playerMmr: 1200,
      roomAvgMmr: 1200,
      tier: 'plata',
      division: 1,
      lp: 50,
      placementGamesLeft: 0,
      demotionShieldGames: 0,
      abandonCount: 0,
      abandoned: false,
      performance: neutralPerf,
    });

    expect(res.score).toBeCloseTo(0.5, 4);
    expect(res.baseLp).toBeCloseTo(1.5, 2);
  });

  it('abandono cuenta como último, aplica -10 LP extra y sanción creciente (5, 15, 60 min)', () => {
    const first = calculateRankedMatchOutcome({
      userId: 'u4',
      placement: 1,
      totalPlayers: 4,
      playerMmr: 1200,
      roomAvgMmr: 1200,
      tier: 'oro',
      division: 3,
      lp: 80,
      placementGamesLeft: 0,
      demotionShieldGames: 0,
      abandonCount: 0,
      abandoned: true,
      performance: neutralPerf,
    });
    expect(first.abandonPenalty).toBe(-10);
    expect(first.lpDelta).toBeLessThanOrEqual(-42);
    expect(first.queueBanMinutes).toBe(5);

    const third = calculateRankedMatchOutcome({
      userId: 'u4',
      placement: 1,
      totalPlayers: 4,
      playerMmr: 1200,
      roomAvgMmr: 1200,
      tier: 'oro',
      division: 3,
      lp: 80,
      placementGamesLeft: 0,
      demotionShieldGames: 0,
      abandonCount: 2,
      abandoned: true,
      performance: neutralPerf,
    });
    expect(third.queueBanMinutes).toBe(60);
  });

  it('ascenso al llegar a 100 LP conserva LP sobrantes, activa escudo de 3 partidas y detecta ascenso de rango', () => {
    const res = calculateRankedMatchOutcome({
      userId: 'u5',
      placement: 1,
      totalPlayers: 4,
      playerMmr: 1200,
      roomAvgMmr: 1200,
      tier: 'oro',
      division: 1,
      lp: 90,
      placementGamesLeft: 0,
      demotionShieldGames: 0,
      abandonCount: 0,
      abandoned: false,
      performance: neutralPerf,
    });

    expect(res.promotedDivision).toBe(true);
    expect(res.promotedTier).toBe(true);
    expect(res.tierAfter).toBe('platino');
    expect(res.divisionAfter).toBe(4);
    expect(res.lpAfter).toBe(90 + res.lpDelta - 100);
    expect(res.demotionShieldGamesAfter).toBe(3);
  });

  it('escudo de descenso impide bajar en 0 LP y luego al agotarse baja a 75 LP de división inferior', () => {
    const protectedRes = calculateRankedMatchOutcome({
      userId: 'u6',
      placement: 4,
      totalPlayers: 4,
      playerMmr: 1200,
      roomAvgMmr: 1200,
      tier: 'platino',
      division: 4,
      lp: 0,
      placementGamesLeft: 0,
      demotionShieldGames: 2,
      abandonCount: 0,
      abandoned: false,
      performance: neutralPerf,
    });

    expect(protectedRes.tierAfter).toBe('platino');
    expect(protectedRes.divisionAfter).toBe(4);
    expect(protectedRes.lpAfter).toBe(0);
    expect(protectedRes.demotedDivision).toBe(false);
    expect(protectedRes.demotionShieldGamesAfter).toBe(1);

    const demotedRes = calculateRankedMatchOutcome({
      userId: 'u6',
      placement: 4,
      totalPlayers: 4,
      playerMmr: 1200,
      roomAvgMmr: 1200,
      tier: 'platino',
      division: 4,
      lp: 0,
      placementGamesLeft: 0,
      demotionShieldGames: 0,
      abandonCount: 0,
      abandoned: false,
      performance: neutralPerf,
    });

    expect(demotedRes.tierAfter).toBe('oro');
    expect(demotedRes.divisionAfter).toBe(1);
    expect(demotedRes.lpAfter).toBe(75);
    expect(demotedRes.demotedDivision).toBe(true);
  });

  it('respeta el piso absoluto en Madera IV (0 LP)', () => {
    const res = calculateRankedMatchOutcome({
      userId: 'u7',
      placement: 4,
      totalPlayers: 4,
      playerMmr: 600,
      roomAvgMmr: 600,
      tier: 'madera',
      division: 4,
      lp: 0,
      placementGamesLeft: 0,
      demotionShieldGames: 0,
      abandonCount: 0,
      abandoned: false,
      performance: neutralPerf,
    });

    expect(res.tierAfter).toBe('madera');
    expect(res.divisionAfter).toBe(4);
    expect(res.lpAfter).toBe(0);
    expect(res.demotedDivision).toBe(false);
  });

  it('tope de ubicación inicial es Oro II incluso con MMR altísimo', () => {
    const assigned = assignInitialRankFromMmr(2800);
    expect(assigned.tier).toBe('oro');
    expect(assigned.division).toBe(2);
  });

  it('regla Top 50 Diamante Rojo: solo los 50 mejores con >= 300 LP entran o se mantienen', () => {
    const pool = Array.from({ length: 55 }, (_, i) => ({
      userId: `p-${i}`,
      tier: i === 54 ? ('diamante_rojo' as const) : ('obsidiana' as const),
      lp: 800 - i * 10, // p-0=800 ... p-49=310, p-50=300, p-54=260 (<300)
      wins: 20,
      mmr: 2200,
    }));

    const evaluated = evaluateDiamanteRojoCutoff(pool);
    const drPlayers = evaluated.filter((p) => p.nextTier === 'diamante_rojo');
    expect(drPlayers.length).toBe(50);
    expect(evaluated[49].nextTier).toBe('diamante_rojo'); // 50th place (310 LP)
    expect(evaluated[50].nextTier).toBe('obsidiana'); // 51st place (300 LP -> outside top 50)
    expect(evaluated[54].nextTier).toBe('obsidiana'); // fell below 300 LP & top 50
  });
});
