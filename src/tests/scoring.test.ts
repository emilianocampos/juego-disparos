import { describe, it, expect } from 'vitest';
import { calculateCasualScore } from '@/game/rules/scoring';
import { calculateMatchCoinReward, normalizeWallet } from '@/game/shop/shopCatalog';

describe('Sistema de puntos casuales', () => {
  it('calcula kills, supervivencia, victoria y bonus de doble kill', () => {
    const res = calculateCasualScore({
      killsTotal: 3,
      doubleKillRounds: 1,
      roundsSurvived: 4,
      diedInFirstRound: false,
      wonMatch: true,
      tiedForFirst: false,
      currentWinStreak: 0,
    });

    // 300 (kills) + 200 (survive) + 300 (win) + 25 (double) = 825
    expect(res.finalPoints).toBe(825);
    expect(res.streakMultiplier).toBe(1);
    expect(res.nextStreak).toBe(1);
  });

  it('aplica multiplicador por racha hasta un máximo de x2', () => {
    const res = calculateCasualScore({
      killsTotal: 1,
      doubleKillRounds: 0,
      roundsSurvived: 2,
      diedInFirstRound: false,
      wonMatch: true,
      tiedForFirst: false,
      currentWinStreak: 10, // capped at x2
    });

    // (100 + 100 + 300) * 2 = 1000
    expect(res.streakMultiplier).toBe(2);
    expect(res.finalPoints).toBe(1000);
  });

  it('aplica penalización de -20 por morir en la primera ronda y reinicia racha', () => {
    const res = calculateCasualScore({
      killsTotal: 0,
      doubleKillRounds: 0,
      roundsSurvived: 0,
      diedInFirstRound: true,
      wonMatch: false,
      tiedForFirst: false,
      currentWinStreak: 3,
    });

    expect(res.firstRoundPenalty).toBe(-20);
    expect(res.finalPoints).toBe(-20);
    expect(res.nextStreak).toBe(0);
  });

  it('reparte puntaje parcial en empate total', () => {
    const res = calculateCasualScore({
      killsTotal: 1,
      doubleKillRounds: 0,
      roundsSurvived: 2,
      diedInFirstRound: false,
      wonMatch: false,
      tiedForFirst: true,
      currentWinStreak: 0,
    });

    // 100 + 100 + 150 = 350
    expect(res.winPoints).toBe(150);
    expect(res.finalPoints).toBe(350);
  });
});

describe('Sistema de monedas de la Tienda', () => {
  it('otorga +3 monedas por kill, +10 por victoria y +5 y +5 por empate', () => {
    const winReward = calculateMatchCoinReward({
      kills: 2,
      wonMatch: true,
      tiedForFirst: false,
    });
    expect(winReward.killCoins).toBe(6);
    expect(winReward.outcomeCoins).toBe(10);
    expect(winReward.totalCoins).toBe(16);

    const tiePlayerA = calculateMatchCoinReward({
      kills: 1,
      wonMatch: false,
      tiedForFirst: true,
    });
    const tiePlayerB = calculateMatchCoinReward({
      kills: 0,
      wonMatch: false,
      tiedForFirst: true,
    });
    expect(tiePlayerA.outcomeCoins).toBe(5);
    expect(tiePlayerB.outcomeCoins).toBe(5);
    expect(tiePlayerA.totalCoins).toBe(8);
    expect(tiePlayerB.totalCoins).toBe(5);
  });

  it('normaliza billetera asegurando ítems base equipables', () => {
    const w = normalizeWallet({ coins: 42, equippedSkin: 'inexistente' });
    expect(w.coins).toBe(42);
    expect(w.equippedSkin).toBe('robot_default');
    expect(w.equippedHat).toBe('hat_none');
  });
});
