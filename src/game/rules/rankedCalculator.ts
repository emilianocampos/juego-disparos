import type { RankTier } from '@/lib/supabase/types';
import {
  RANK_CONFIG,
  RANK_TIERS,
  TIER_MAP,
  computeAbsoluteRating,
} from '@/game/rules/rankConfig';

export interface RankedPerformanceStats {
  kills: number;
  roundsSurvived: number;
  avgRoundsSurvived: number;
  readingAccuracy: number; // 0..1 (% shots close to a rival angle)
  afkOrNoAimDeaths: number;
}

export interface RankedPlayerMatchInput {
  userId: string;
  placement: number; // 1 = winner; ties use average placement (e.g. 2.5)
  totalPlayers: number; // N (2..8)
  playerMmr: number;
  roomAvgMmr: number;
  tier: RankTier;
  division: number | null;
  lp: number;
  placementGamesLeft: number;
  demotionShieldGames: number;
  abandonCount: number;
  abandoned: boolean;
  performance: RankedPerformanceStats;
}

export interface RankedLpBreakdown {
  score: number;
  baseLp: number;
  performanceModifier: number;
  mmrMultiplier: number;
  abandonPenalty: number;
  lpDelta: number;
  mmrBefore: number;
  mmrAfter: number;
  tierBefore: RankTier;
  divisionBefore: number | null;
  lpBefore: number;
  tierAfter: RankTier;
  divisionAfter: number | null;
  lpAfter: number;
  promotedDivision: boolean;
  promotedTier: boolean;
  demotedDivision: boolean;
  demotionShieldGamesAfter: number;
  placementGamesLeftAfter: number;
  queueBanMinutes: number;
}

const DIVISION_TIERS: Array<Exclude<RankTier, 'unranked' | 'obsidiana' | 'diamante_rojo'>> = [
  'madera',
  'bronce',
  'plata',
  'oro',
  'platino',
  'diamante',
];

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

/**
 * Computes the gameplay performance modifier in [-10, +10] LP.
 */
export function calculatePerformanceModifier(perf: RankedPerformanceStats): number {
  const killBonus = Math.min(5, perf.kills * 2.2);
  const survivalDiff = clamp((perf.roundsSurvived - perf.avgRoundsSurvived) * 1.5, -3, 3);
  const accuracyBonus = (clamp(perf.readingAccuracy, 0, 1) - 0.35) * 6; // up to ~+3.9 / -2.1
  const afkPenalty = perf.afkOrNoAimDeaths * -4;

  const total = killBonus + survivalDiff + accuracyBonus + afkPenalty;
  return Number(
    clamp(total, RANK_CONFIG.PERF_MOD_MIN, RANK_CONFIG.PERF_MOD_MAX).toFixed(2)
  );
}

/**
 * Computes the MMR multiplier in [0.7, 1.3].
 * - Winning with lower MMR than room average -> higher gain multiplier.
 * - Losing with higher MMR than room average -> harsher loss multiplier.
 */
export function calculateMmrMultiplier(
  playerMmr: number,
  roomAvgMmr: number,
  isPositiveOutcome: boolean
): number {
  const diff = roomAvgMmr - playerMmr; // positive if room is stronger than player
  const normalized = clamp(diff / 400, -1, 1);

  const mult = isPositiveOutcome
    ? 1 + normalized * 0.3
    : 1 - normalized * 0.3;

  return Number(clamp(mult, RANK_CONFIG.MMR_MULT_MIN, RANK_CONFIG.MMR_MULT_MAX).toFixed(3));
}

/**
 * Maps an MMR value to an initial tier & division after completing placements,
 * strictly capped at Oro II.
 */
export function assignInitialRankFromMmr(mmr: number): {
  tier: Exclude<RankTier, 'unranked'>;
  division: number;
  lp: number;
} {
  // Linear mapping: 600 -> Madera IV, 1400+ -> capped at Oro II
  const clampedRating = clamp(Math.round((mmr - 600) * 1.75), 0, 1499);
  const capRating = computeAbsoluteRating(
    RANK_CONFIG.PLACEMENT_MAX_TIER,
    RANK_CONFIG.PLACEMENT_MAX_DIVISION,
    50
  );
  const effective = Math.min(clampedRating, capRating);

  const tierIndex = Math.min(
    DIVISION_TIERS.length - 1,
    Math.floor(effective / 400)
  );
  const tier = DIVISION_TIERS[tierIndex];
  const withinTier = effective - tierIndex * 400;
  const division = 4 - Math.min(3, Math.floor(withinTier / 100));
  const lp = withinTier % 100;

  return { tier, division, lp };
}

function stepUpDivision(
  tier: Exclude<RankTier, 'unranked'>,
  division: number | null
): { tier: Exclude<RankTier, 'unranked'>; division: number | null; crossedTier: boolean } {
  if (tier === 'obsidiana' || tier === 'diamante_rojo') {
    return { tier, division: null, crossedTier: false };
  }
  const div = division ?? 4;
  if (div > 1) {
    return { tier, division: div - 1, crossedTier: false };
  }
  const idx = DIVISION_TIERS.indexOf(tier);
  if (idx < DIVISION_TIERS.length - 1) {
    return { tier: DIVISION_TIERS[idx + 1], division: 4, crossedTier: true };
  }
  // Diamante I -> Obsidiana
  return { tier: 'obsidiana', division: null, crossedTier: true };
}

function stepDownDivision(
  tier: Exclude<RankTier, 'unranked'>,
  division: number | null
): { tier: Exclude<RankTier, 'unranked'>; division: number | null; atFloor: boolean } {
  if (tier === 'obsidiana' || tier === 'diamante_rojo') {
    return { tier: 'diamante', division: 1, atFloor: false };
  }
  const div = division ?? 4;
  if (div < 4) {
    return { tier, division: div + 1, atFloor: false };
  }
  const idx = DIVISION_TIERS.indexOf(tier);
  if (idx > 0) {
    return { tier: DIVISION_TIERS[idx - 1], division: 1, atFloor: false };
  }
  // Madera IV floor
  return { tier: 'madera', division: 4, atFloor: true };
}

/**
 * Full authoritative Ranked match LP + MMR + promotion/demotion calculation.
 */
export function calculateRankedMatchOutcome(
  input: RankedPlayerMatchInput
): RankedLpBreakdown {
  const N = Math.max(2, input.totalPlayers);
  const effectivePlacement = input.abandoned ? N : clamp(input.placement, 1, N);

  const score = (N - effectivePlacement) / (N - 1);
  const baseLp = RANK_CONFIG.BASE_MIN + RANK_CONFIG.BASE_SPAN * score;
  const performanceModifier = input.abandoned
    ? RANK_CONFIG.PERF_MOD_MIN
    : calculatePerformanceModifier(input.performance);

  const preMult = baseLp + performanceModifier;
  const mmrMultiplier = calculateMmrMultiplier(
    input.playerMmr,
    input.roomAvgMmr,
    preMult >= 0
  );

  const rawDelta = Math.round(preMult * mmrMultiplier);
  const cappedDelta = clamp(rawDelta, RANK_CONFIG.LP_CAP_MIN, RANK_CONFIG.LP_CAP_MAX);
  const abandonPenalty = input.abandoned ? RANK_CONFIG.ABANDON_EXTRA_LP_PENALTY : 0;
  const lpDelta = cappedDelta + abandonPenalty;

  // MMR update (Elo expected score vs room average)
  const expected = 1 / (1 + Math.pow(10, (input.roomAvgMmr - input.playerMmr) / 400));
  const kFactor =
    input.placementGamesLeft > 0 ? RANK_CONFIG.MMR_K_PLACEMENT : RANK_CONFIG.MMR_K_NORMAL;
  const mmrAfter = Number((input.playerMmr + kFactor * (score - expected)).toFixed(1));

  // Abandon queue ban escalation (5 min, 15 min, 60 min)
  const queueBanMinutes = input.abandoned
    ? RANK_CONFIG.ABANDON_BAN_MINUTES[
        Math.min(input.abandonCount, RANK_CONFIG.ABANDON_BAN_MINUTES.length - 1)
      ]
    : 0;

  // Placements handling
  if (input.placementGamesLeft > 0) {
    const leftAfter = input.placementGamesLeft - 1;
    if (leftAfter === 0) {
      const assigned = assignInitialRankFromMmr(mmrAfter);
      return {
        score,
        baseLp: Number(baseLp.toFixed(2)),
        performanceModifier,
        mmrMultiplier,
        abandonPenalty,
        lpDelta,
        mmrBefore: input.playerMmr,
        mmrAfter,
        tierBefore: input.tier,
        divisionBefore: input.division,
        lpBefore: input.lp,
        tierAfter: assigned.tier,
        divisionAfter: assigned.division,
        lpAfter: assigned.lp,
        promotedDivision: true,
        promotedTier: true,
        demotedDivision: false,
        demotionShieldGamesAfter: RANK_CONFIG.DEMOTION_SHIELD_GAMES,
        placementGamesLeftAfter: 0,
        queueBanMinutes,
      };
    }

    return {
      score,
      baseLp: Number(baseLp.toFixed(2)),
      performanceModifier,
      mmrMultiplier,
      abandonPenalty,
      lpDelta: 0,
      mmrBefore: input.playerMmr,
      mmrAfter,
      tierBefore: 'unranked',
      divisionBefore: null,
      lpBefore: 0,
      tierAfter: 'unranked',
      divisionAfter: null,
      lpAfter: 0,
      promotedDivision: false,
      promotedTier: false,
      demotedDivision: false,
      demotionShieldGamesAfter: 0,
      placementGamesLeftAfter: leftAfter,
      queueBanMinutes,
    };
  }

  let tierAfter: Exclude<RankTier, 'unranked'> =
    input.tier === 'unranked' ? 'madera' : input.tier;
  let divisionAfter: number | null = TIER_MAP[tierAfter].hasDivisions
    ? (input.division ?? 4)
    : null;
  let lpAfter = input.lp;
  let shieldAfter = input.demotionShieldGames;
  let promotedDivision = false;
  let promotedTier = false;
  let demotedDivision = false;

  if (lpDelta >= 0) {
    lpAfter += lpDelta;
    if (TIER_MAP[tierAfter].hasDivisions && lpAfter >= RANK_CONFIG.LP_PER_DIVISION) {
      const overflow = lpAfter - RANK_CONFIG.LP_PER_DIVISION;
      const next = stepUpDivision(tierAfter, divisionAfter);
      tierAfter = next.tier;
      divisionAfter = next.division;
      lpAfter = overflow;
      promotedDivision = true;
      promotedTier = next.crossedTier;
      shieldAfter = RANK_CONFIG.DEMOTION_SHIELD_GAMES;
    }
  } else {
    // Negative LP delta
    if (input.lp === 0) {
      if (shieldAfter > 0) {
        // Demotion shield protects player at 0 LP
        shieldAfter = Math.max(0, shieldAfter - 1);
        lpAfter = 0;
      } else {
        const down = stepDownDivision(tierAfter, divisionAfter);
        if (down.atFloor) {
          // Madera IV floor: never below 0 LP
          tierAfter = 'madera';
          divisionAfter = 4;
          lpAfter = 0;
        } else {
          tierAfter = down.tier;
          divisionAfter = down.division;
          lpAfter = RANK_CONFIG.DEMOTION_RESET_LP;
          demotedDivision = true;
        }
      }
    } else {
      lpAfter = Math.max(0, input.lp + lpDelta);
    }
  }

  return {
    score,
    baseLp: Number(baseLp.toFixed(2)),
    performanceModifier,
    mmrMultiplier,
    abandonPenalty,
    lpDelta,
    mmrBefore: input.playerMmr,
    mmrAfter,
    tierBefore: input.tier,
    divisionBefore: input.division,
    lpBefore: input.lp,
    tierAfter,
    divisionAfter,
    lpAfter,
    promotedDivision,
    promotedTier,
    demotedDivision,
    demotionShieldGamesAfter: shieldAfter,
    placementGamesLeftAfter: 0,
    queueBanMinutes,
  };
}

/**
 * Evaluates the hourly Top 50 Diamante Rojo cutoff:
 * Only the top 50 players in Obsidiana/Diamante Rojo with at least 300 LP earn/keep Diamante Rojo.
 */
export function evaluateDiamanteRojoCutoff<
  T extends { userId: string; tier: RankTier; lp: number; wins?: number; mmr?: number }
>(players: T[]): Array<T & { nextTier: RankTier }> {
  const eligible = players
    .filter(
      (p) =>
        (p.tier === 'obsidiana' || p.tier === 'diamante_rojo') &&
        p.lp >= RANK_CONFIG.DIAMANTE_ROJO_MIN_LP
    )
    .sort((a, b) => {
      if (b.lp !== a.lp) return b.lp - a.lp;
      if ((b.wins ?? 0) !== (a.wins ?? 0)) return (b.wins ?? 0) - (a.wins ?? 0);
      return (b.mmr ?? 0) - (a.mmr ?? 0);
    });

  const eliteIds = new Set(
    eligible.slice(0, RANK_CONFIG.DIAMANTE_ROJO_TOP_N).map((p) => p.userId)
  );

  return players.map((p) => {
    if (p.tier !== 'obsidiana' && p.tier !== 'diamante_rojo') {
      return { ...p, nextTier: p.tier };
    }
    return {
      ...p,
      nextTier: eliteIds.has(p.userId) ? 'diamante_rojo' : 'obsidiana',
    };
  });
}

/**
 * Computes end-of-season soft reset (8 weeks):
 * Pulls MMR halfway toward 1000, drops ~2 divisions, sets 3 placement games.
 */
export function computeSeasonSoftReset(
  mmr: number,
  tier: RankTier,
  division: number | null
) {
  const newMmr = Number(
    ((mmr + RANK_CONFIG.SEASON_RESET_MEAN_MMR) / 2).toFixed(1)
  );
  let nextTier: Exclude<RankTier, 'unranked'> =
    tier === 'unranked' ? 'madera' : tier;
  let nextDiv = division;

  for (let i = 0; i < RANK_CONFIG.SEASON_RESET_DIVISIONS_DROP; i++) {
    const down = stepDownDivision(nextTier, nextDiv);
    nextTier = down.tier;
    nextDiv = down.division;
  }

  return {
    mmr: newMmr,
    tier: nextTier,
    division: nextDiv,
    lp: 0,
    placementGamesLeft: RANK_CONFIG.SEASON_RESET_PLACEMENTS,
  };
}

export { RANK_TIERS };
