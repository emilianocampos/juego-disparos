export interface CasualMatchPlayerInput {
  killsTotal: number;
  doubleKillRounds: number;
  roundsSurvived: number;
  diedInFirstRound: boolean;
  wonMatch: boolean;
  tiedForFirst: boolean;
  currentWinStreak: number; // streak BEFORE this match
}

export interface CasualScoreBreakdown {
  killPoints: number;
  survivalPoints: number;
  winPoints: number;
  doubleKillBonus: number;
  firstRoundPenalty: number;
  streakMultiplier: number;
  rawSubtotal: number;
  finalPoints: number;
  nextStreak: number;
}

export const SCORING_CONFIG = {
  POINTS_PER_KILL: 100,
  POINTS_PER_ROUND_SURVIVED: 50,
  POINTS_WIN_MATCH: 300,
  POINTS_TIE_MATCH: 150,
  DOUBLE_KILL_BONUS: 25,
  FIRST_ROUND_DEATH_PENALTY: -20,
  STREAK_STEP: 0.2,
  MAX_STREAK_MULTIPLIER: 2.0,
} as const;

export function calculateCasualScore(input: CasualMatchPlayerInput): CasualScoreBreakdown {
  const killPoints = input.killsTotal * SCORING_CONFIG.POINTS_PER_KILL;
  const survivalPoints = input.roundsSurvived * SCORING_CONFIG.POINTS_PER_ROUND_SURVIVED;
  const winPoints = input.wonMatch
    ? SCORING_CONFIG.POINTS_WIN_MATCH
    : input.tiedForFirst
      ? SCORING_CONFIG.POINTS_TIE_MATCH
      : 0;
  const doubleKillBonus = input.doubleKillRounds * SCORING_CONFIG.DOUBLE_KILL_BONUS;
  const firstRoundPenalty = input.diedInFirstRound
    ? SCORING_CONFIG.FIRST_ROUND_DEATH_PENALTY
    : 0;

  const nextStreak = input.wonMatch ? input.currentWinStreak + 1 : 0;
  const streakMultiplier = input.wonMatch
    ? Math.min(
        SCORING_CONFIG.MAX_STREAK_MULTIPLIER,
        1 + input.currentWinStreak * SCORING_CONFIG.STREAK_STEP
      )
    : 1;

  const rawSubtotal =
    killPoints + survivalPoints + winPoints + doubleKillBonus + firstRoundPenalty;

  const finalPoints =
    rawSubtotal > 0 ? Math.round(rawSubtotal * streakMultiplier) : rawSubtotal;

  return {
    killPoints,
    survivalPoints,
    winPoints,
    doubleKillBonus,
    firstRoundPenalty,
    streakMultiplier: Number(streakMultiplier.toFixed(2)),
    rawSubtotal,
    finalPoints,
    nextStreak,
  };
}
