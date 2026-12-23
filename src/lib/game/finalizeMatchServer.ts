import { getAdminClient } from '@/lib/supabase/admin';
import { calculateCasualScore } from '@/game/rules/scoring';
import { calculateRankedMatchOutcome } from '@/game/rules/rankedCalculator';
import { computeAbsoluteRating } from '@/game/rules/rankConfig';
import {
  awardMatchCoinsForParticipants,
  type MatchCoinAwardSummary,
} from '@/lib/game/walletServer';
import type { RankTier } from '@/lib/supabase/types';

interface RoundRow {
  round_number: number;
  result: {
    eliminatedIds?: string[];
    killsByShooter?: Record<string, string[]>;
    accuracyByShooter?: Record<string, number>;
  } | null;
}

export interface RankedOutcomeSummary {
  userId: string;
  placement: number;
  tierBefore: RankTier;
  divisionBefore: number | null;
  lpBefore: number;
  tierAfter: RankTier;
  divisionAfter: number | null;
  lpAfter: number;
  lpDelta: number;
  mmrBefore: number;
  mmrAfter: number;
  placementGamesLeftAfter: number;
  justFinishedPlacements: boolean;
  promotedTier: boolean;
}

export interface FinalizeMatchOutput {
  rankedResults: Record<string, RankedOutcomeSummary>;
  coinRewards: Record<string, MatchCoinAwardSummary>;
}

/**
 * Authoritative server-side match finalization:
 * Computes exact casual points, awards coins (+3 kill, +10 win, +5 tie) and updates `player_stats`.
 * If `isRanked`, also updates `ranked_profiles`, `ranked_match_results` and `rank_history`.
 */
export async function finalizeMatchOnServer(params: {
  matchId: string;
  roomId: string;
  isRanked: boolean;
  winnerId: string | null;
  isTie: boolean;
  participantIds: string[];
  abandonedUserIds?: string[];
}): Promise<FinalizeMatchOutput> {
  const admin = getAdminClient();
  const {
    matchId,
    isRanked,
    winnerId,
    isTie,
    participantIds,
    abandonedUserIds = [],
  } = params;
  const abandonedSet = new Set(abandonedUserIds);
  const rankedSummaries: Record<string, RankedOutcomeSummary> = {};

  if (participantIds.length === 0) {
    return { rankedResults: rankedSummaries, coinRewards: {} };
  }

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

  // 1. Update casual player_stats for all participants in parallel
  const { data: existingStatsRows } = await admin
    .from('player_stats')
    .select('*')
    .in('user_id', participantIds);

  const statsMap = new Map((existingStatsRows ?? []).map((s) => [s.user_id as string, s]));

  await Promise.all(
    participantIds.map(async (uid) => {
      const prev = statsMap.get(uid);
      const wonMatch = winnerId === uid;
      const elimRound = eliminatedRoundByUser[uid];
      const tiedForFirst = isTie && (elimRound === undefined || elimRound === totalRounds);
      const roundsSurvived = wonMatch
        ? totalRounds
        : elimRound !== undefined
          ? Math.max(0, elimRound - 1)
          : Math.max(0, totalRounds - 1);
      const diedInFirstRound = !wonMatch && !tiedForFirst && (elimRound === 1 || abandonedSet.has(uid));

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
    })
  );

  // Award match coins (+3 per kill, +10 win, +5 tie "5 y 5")
  const coinRewards = await awardMatchCoinsForParticipants(
    participantIds.map((uid) => {
      const wonMatch = winnerId === uid;
      const elimRound = eliminatedRoundByUser[uid];
      const tiedForFirst =
        isTie && (elimRound === undefined || elimRound === totalRounds);
      return {
        userId: uid,
        kills: killsByUser[uid] ?? 0,
        wonMatch,
        tiedForFirst,
      };
    })
  );

  // Anti-ELO-fraud: Ranked LP/MMR strictly requires at least 3 participants
  if (!isRanked || participantIds.length < 3) {
    return { rankedResults: rankedSummaries, coinRewards };
  }

  // 2. Ranked LP/MMR finalization
  const { data: season } = await admin
    .from('seasons')
    .select('id')
    .eq('is_active', true)
    .maybeSingle();

  if (!season) return { rankedResults: rankedSummaries, coinRewards };

  const { data: rankedRows } = await admin
    .from('ranked_profiles')
    .select('*')
    .eq('season_id', season.id)
    .in('user_id', participantIds);

  const rankedMap = new Map((rankedRows ?? []).map((r) => [r.user_id as string, r]));
  const roomAvgMmr =
    participantIds.reduce((acc, uid) => acc + (rankedMap.get(uid)?.mmr ?? 1000), 0) /
    participantIds.length;

  // Rank participants by survival (winner first, abandoned last, then latest eliminated round)
  const sorted = [...participantIds].sort((a, b) => {
    if (a === winnerId) return -1;
    if (b === winnerId) return 1;
    if (abandonedSet.has(a) && !abandonedSet.has(b)) return 1;
    if (!abandonedSet.has(a) && abandonedSet.has(b)) return -1;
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

  await Promise.all(
    sorted.map(async (uid, idx) => {
      const rp = rankedMap.get(uid);
      const isAbandoned = abandonedSet.has(uid);
      const placement = isAbandoned
        ? participantIds.length
        : isTie && idx < 2
          ? 1.5
          : idx + 1;
      const accObj = accuracySumByUser[uid];
      const readingAccuracy = accObj && accObj.count > 0 ? accObj.sum / accObj.count : 0.4;
      const roundsSurvived =
        uid === winnerId ? totalRounds : Math.max(0, (eliminatedRoundByUser[uid] ?? totalRounds) - 1);

      const tierBefore = (rp?.tier ?? 'unranked') as RankTier;
      const divisionBefore = rp?.division ?? null;
      const lpBefore = rp?.lp ?? 0;
      const mmrBefore = rp?.mmr ?? 1000;

      const outcome = calculateRankedMatchOutcome({
        userId: uid,
        placement,
        totalPlayers: participantIds.length,
        playerMmr: mmrBefore,
        roomAvgMmr,
        tier: tierBefore,
        division: divisionBefore,
        lp: lpBefore,
        placementGamesLeft: rp?.placement_games_left ?? 10,
        demotionShieldGames: rp?.demotion_shield_games ?? 0,
        abandonCount: rp?.abandon_count ?? 0,
        abandoned: isAbandoned,
        performance: {
          kills: killsByUser[uid] ?? 0,
          roundsSurvived,
          avgRoundsSurvived,
          readingAccuracy,
          afkOrNoAimDeaths: isAbandoned ? 1 : 0,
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

      const nextAbandonCount = (rp?.abandon_count ?? 0) + (isAbandoned ? 1 : 0);
      const queueBanUntil =
        outcome.queueBanMinutes > 0
          ? new Date(Date.now() + outcome.queueBanMinutes * 60_000).toISOString()
          : rp?.queue_ban_until ?? null;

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
        abandon_count: nextAbandonCount,
        queue_ban_until: queueBanUntil,
        last_ranked_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      });

      await admin.from('ranked_match_results').upsert(
        {
          match_id: matchId,
          user_id: uid,
          season_id: season.id,
          placement: Math.max(1, Math.round(placement)),
          lp_before: lpBefore,
          lp_after: outcome.lpAfter,
          lp_delta: outcome.lpDelta,
          tier_before: tierBefore,
          division_before: divisionBefore,
          tier_after: outcome.tierAfter,
          division_after: outcome.divisionAfter,
          mmr_before: mmrBefore,
          mmr_after: outcome.mmrAfter,
          performance: {
            kills: killsByUser[uid] ?? 0,
            roundsSurvived,
            readingAccuracy: Number(readingAccuracy.toFixed(2)),
            baseLp: outcome.baseLp,
            performanceModifier: outcome.performanceModifier,
            mmrMultiplier: outcome.mmrMultiplier,
            abandonPenalty: outcome.abandonPenalty,
          },
          abandoned: isAbandoned,
        },
        { onConflict: 'match_id,user_id' }
      );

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

      rankedSummaries[uid] = {
        userId: uid,
        placement: Math.max(1, Math.round(placement)),
        tierBefore,
        divisionBefore,
        lpBefore,
        tierAfter: outcome.tierAfter,
        divisionAfter: outcome.divisionAfter,
        lpAfter: outcome.lpAfter,
        lpDelta: outcome.lpDelta,
        mmrBefore,
        mmrAfter: outcome.mmrAfter,
        placementGamesLeftAfter: outcome.placementGamesLeftAfter,
        justFinishedPlacements:
          tierBefore === 'unranked' && outcome.tierAfter !== 'unranked',
        promotedTier: outcome.promotedTier,
      };
    })
  );

  return { rankedResults: rankedSummaries, coinRewards };
}
