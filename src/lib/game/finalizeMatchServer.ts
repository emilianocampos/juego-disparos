import { getAdminClient } from '@/lib/supabase/admin';
import { calculateCasualScore } from '@/game/rules/scoring';
import { calculateRankedMatchOutcome } from '@/game/rules/rankedCalculator';
import { computeAbsoluteRating } from '@/game/rules/rankConfig';
import type { RankTier } from '@/lib/supabase/types';

interface RoundRow {
  round_number: number;
  result: {
    eliminatedIds?: string[];
    killsByShooter?: Record<string, string[]>;
    accuracyByShooter?: Record<string, number>;
  } | null;
}

/**
 * Authoritative server-side match finalization:
 * Computes exact casual points (+100 kill, +50 survive, +300 win, +150 tie, +25 double kill, -20 R1 death, streak x2)
 * and updates `player_stats`. If `isRanked`, also updates `ranked_profiles`, `ranked_match_results` and `rank_history`.
 */
export async function finalizeMatchOnServer(params: {
  matchId: string;
  roomId: string;
  isRanked: boolean;
  winnerId: string | null;
  isTie: boolean;
  participantIds: string[];
}) {
  const admin = getAdminClient();
  const { matchId, isRanked, winnerId, isTie, participantIds } = params;

  if (participantIds.length === 0) return;

  const { data: roundsData } = await admin
    .from('rounds')
    .select('round_number, result')
    .eq('match_id', matchId)
    .order('round_number', { ascending: true });

  const rounds = (roundsData ?? []) as RoundRow[];
  const totalRounds = Math.max(1, rounds.length);

  // Tally stats per participant from authoritative round results
  const killsByUser: Record<string, number> = {};
  const doubleKillRoundsByUser: Record<string, number> = {};
  const eliminatedRoundByUser: Record<string, number> = {};
  const accuracySumByUser: Record<string, { sum: number; count: number }> = {};

  for (const uid of participantIds) {
    killsByUser[uid] = 0;
    doubleKillRoundsByUser[uid] = 0;
    accuracySumByUser[uid] = { sum: 0, count: 0 };
  }

  for (const r of rounds) {
    const res = r.result;
    if (!res) continue;

    for (const elimId of res.eliminatedIds ?? []) {
      if (eliminatedRoundByUser[elimId] === undefined) {
        eliminatedRoundByUser[elimId] = r.round_number;
      }
    }

    for (const [shooterId, victims] of Object.entries(res.killsByShooter ?? {})) {
      if (killsByUser[shooterId] !== undefined) {
        killsByUser[shooterId] += victims.length;
        if (victims.length >= 2) {
          doubleKillRoundsByUser[shooterId] += 1;
        }
      }
    }

    for (const [shooterId, errRad] of Object.entries(res.accuracyByShooter ?? {})) {
      if (accuracySumByUser[shooterId]) {
        const closeness = Math.max(0, 1 - errRad / (Math.PI / 2));
        accuracySumByUser[shooterId].sum += closeness;
        accuracySumByUser[shooterId].count += 1;
      }
    }
  }

  // 1. Update casual player_stats for all participants
  const { data: existingStatsRows } = await admin
    .from('player_stats')
    .select('*')
    .in('user_id', participantIds);

  const statsMap = new Map((existingStatsRows ?? []).map((s) => [s.user_id as string, s]));

  for (const uid of participantIds) {
    const prev = statsMap.get(uid);
    const wonMatch = winnerId === uid;
    const elimRound = eliminatedRoundByUser[uid];
    const tiedForFirst = isTie && (elimRound === undefined || elimRound === totalRounds);
    const roundsSurvived = wonMatch
      ? totalRounds
      : elimRound !== undefined
        ? Math.max(0, elimRound - 1)
        : Math.max(0, totalRounds - 1);
    const diedInFirstRound = !wonMatch && !tiedForFirst && elimRound === 1;

    const score = calculateCasualScore({
      killsTotal: killsByUser[uid] ?? 0,
      doubleKillRounds: doubleKillRoundsByUser[uid] ?? 0,
      roundsSurvived,
      diedInFirstRound,
      wonMatch,
      tiedForFirst,
      currentWinStreak: prev?.current_streak ?? 0,
    });

    await admin.from('player_stats').upsert({
      user_id: uid,
      total_points: Math.max(0, (prev?.total_points ?? 0) + score.finalPoints),
      weekly_points: Math.max(0, (prev?.weekly_points ?? 0) + score.finalPoints),
      wins: (prev?.wins ?? 0) + (wonMatch ? 1 : 0),
      kills: (prev?.kills ?? 0) + (killsByUser[uid] ?? 0),
      matches_played: (prev?.matches_played ?? 0) + 1,
      current_streak: score.nextStreak,
      best_streak: Math.max(prev?.best_streak ?? 0, score.nextStreak),
      updated_at: new Date().toISOString(),
    });
  }

  if (!isRanked || participantIds.length < 2) return;

  // 2. Ranked LP/MMR finalization
  const { data: season } = await admin
    .from('seasons')
    .select('id')
    .eq('is_active', true)
    .maybeSingle();

  if (!season) return;

  const { data: rankedRows } = await admin
    .from('ranked_profiles')
    .select('*')
    .eq('season_id', season.id)
    .in('user_id', participantIds);

  const rankedMap = new Map((rankedRows ?? []).map((r) => [r.user_id as string, r]));
  const roomAvgMmr =
    participantIds.reduce((acc, uid) => acc + (rankedMap.get(uid)?.mmr ?? 1000), 0) /
    participantIds.length;

  // Rank participants by survival (winner first, then latest eliminated round)
  const sorted = [...participantIds].sort((a, b) => {
    if (a === winnerId) return -1;
    if (b === winnerId) return 1;
    const ra = eliminatedRoundByUser[a] ?? totalRounds;
    const rb = eliminatedRoundByUser[b] ?? totalRounds;
    return rb - ra;
  });

  const avgRoundsSurvived =
    participantIds.reduce((acc, uid) => {
      const r =
        uid === winnerId ? totalRounds : Math.max(0, (eliminatedRoundByUser[uid] ?? totalRounds) - 1);
      return acc + r;
    }, 0) / participantIds.length;

  for (let idx = 0; idx < sorted.length; idx++) {
    const uid = sorted[idx];
    const rp = rankedMap.get(uid);
    const placement = isTie && idx < 2 ? 1.5 : idx + 1;
    const accObj = accuracySumByUser[uid];
    const readingAccuracy = accObj && accObj.count > 0 ? accObj.sum / accObj.count : 0.4;
    const roundsSurvived =
      uid === winnerId ? totalRounds : Math.max(0, (eliminatedRoundByUser[uid] ?? totalRounds) - 1);

    const outcome = calculateRankedMatchOutcome({
      userId: uid,
      placement,
      totalPlayers: participantIds.length,
      playerMmr: rp?.mmr ?? 1000,
      roomAvgMmr,
      tier: (rp?.tier ?? 'unranked') as RankTier,
      division: rp?.division ?? null,
      lp: rp?.lp ?? 0,
      placementGamesLeft: rp?.placement_games_left ?? 10,
      demotionShieldGames: rp?.demotion_shield_games ?? 0,
      abandonCount: rp?.abandon_count ?? 0,
      abandoned: false,
      performance: {
        kills: killsByUser[uid] ?? 0,
        roundsSurvived,
        avgRoundsSurvived,
        readingAccuracy,
        afkOrNoAimDeaths: 0,
      },
    });

    const newAbs = computeAbsoluteRating(
      outcome.tierAfter,
      outcome.divisionAfter,
      outcome.lpAfter
    );
    const oldPeakAbs = rp?.peak_tier
      ? computeAbsoluteRating(rp.peak_tier as RankTier, rp.peak_division, rp.peak_lp)
      : -1;

    await admin.from('ranked_profiles').upsert({
      user_id: uid,
      season_id: season.id,
      mmr: outcome.mmrAfter,
      tier: outcome.tierAfter,
      division: outcome.divisionAfter,
      lp: outcome.lpAfter,
      placement_games_left: outcome.placementGamesLeftAfter,
      peak_tier:
        newAbs > oldPeakAbs && outcome.tierAfter !== 'unranked'
          ? outcome.tierAfter
          : rp?.peak_tier ?? null,
      peak_division:
        newAbs > oldPeakAbs && outcome.tierAfter !== 'unranked'
          ? outcome.divisionAfter
          : rp?.peak_division ?? null,
      peak_lp:
        newAbs > oldPeakAbs && outcome.tierAfter !== 'unranked'
          ? outcome.lpAfter
          : rp?.peak_lp ?? 0,
      demotion_shield_games: outcome.demotionShieldGamesAfter,
      wins: (rp?.wins ?? 0) + (uid === winnerId ? 1 : 0),
      losses: (rp?.losses ?? 0) + (uid === winnerId ? 0 : 1),
      last_ranked_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });

    if (outcome.tierAfter !== 'unranked') {
      await admin.from('rank_history').insert({
        user_id: uid,
        season_id: season.id,
        tier: outcome.tierAfter,
        division: outcome.divisionAfter,
        lp: outcome.lpAfter,
        absolute_rating: newAbs,
      });
    }
  }
}
