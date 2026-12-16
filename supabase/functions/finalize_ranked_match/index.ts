import { corsHeaders, jsonResponse } from '../_shared/cors.ts';
import { getAdminClient, getAuthenticatedUser } from '../_shared/supabase.ts';

interface PlayerFinishPayload {
  userId: string;
  placement: number;
  kills: number;
  doubleKillRounds: number;
  roundsSurvived: number;
  diedInFirstRound: boolean;
  wonMatch: boolean;
  tiedForFirst: boolean;
  readingAccuracy: number;
  afkOrNoAimDeaths: number;
  abandoned: boolean;
}

const DIVISION_TIERS = ['madera', 'bronce', 'plata', 'oro', 'platino', 'diamante'];
const BAN_MINUTES = [5, 15, 60];

function clamp(v: number, min: number, max: number) {
  return Math.max(min, Math.min(max, v));
}

function absoluteRating(tier: string, division: number | null, lp: number): number {
  const idx = DIVISION_TIERS.indexOf(tier);
  if (idx >= 0) return idx * 400 + (4 - (division ?? 4)) * 100 + clamp(lp, 0, 99);
  if (tier === 'obsidiana' || tier === 'diamante_rojo') return 2400 + Math.max(0, lp);
  return -1;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  const caller = await getAuthenticatedUser(req);
  if (!caller) return jsonResponse({ error: 'No autenticado' }, 401);

  const { matchId, players } = (await req.json().catch(() => ({}))) as {
    matchId?: string;
    players?: PlayerFinishPayload[];
  };

  if (!matchId || !Array.isArray(players) || players.length < 2) {
    return jsonResponse({ error: 'Payload inválido' }, 400);
  }

  const admin = getAdminClient();

  const { data: match } = await admin
    .from('matches')
    .select('id, is_ranked, ended_at')
    .eq('id', matchId)
    .single();

  if (!match) return jsonResponse({ error: 'Partida no encontrada' }, 404);

  // 1. Update casual player_stats for all participants (server-only)
  for (const p of players) {
    const { data: existing } = await admin
      .from('player_stats')
      .select('*')
      .eq('user_id', p.userId)
      .maybeSingle();

    const prevStreak = existing?.current_streak ?? 0;
    const rawSubtotal =
      p.kills * 100 +
      p.roundsSurvived * 50 +
      (p.wonMatch ? 300 : p.tiedForFirst ? 150 : 0) +
      p.doubleKillRounds * 25 +
      (p.diedInFirstRound ? -20 : 0);

    const mult = p.wonMatch ? Math.min(2, 1 + prevStreak * 0.2) : 1;
    const pts = rawSubtotal > 0 ? Math.round(rawSubtotal * mult) : rawSubtotal;
    const nextStreak = p.wonMatch ? prevStreak + 1 : 0;

    await admin.from('player_stats').upsert({
      user_id: p.userId,
      total_points: Math.max(0, (existing?.total_points ?? 0) + pts),
      weekly_points: Math.max(0, (existing?.weekly_points ?? 0) + pts),
      wins: (existing?.wins ?? 0) + (p.wonMatch ? 1 : 0),
      kills: (existing?.kills ?? 0) + p.kills,
      matches_played: (existing?.matches_played ?? 0) + 1,
      current_streak: nextStreak,
      best_streak: Math.max(existing?.best_streak ?? 0, nextStreak),
      updated_at: new Date().toISOString(),
    });
  }

  if (!match.is_ranked) {
    return jsonResponse({ ok: true, ranked: false });
  }

  // 2. Ranked finalization (active season)
  const { data: season } = await admin
    .from('seasons')
    .select('id')
    .eq('is_active', true)
    .single();

  if (!season) return jsonResponse({ error: 'No hay temporada ranked activa' }, 400);

  // Guard against double finalization
  const { count: existingResults } = await admin
    .from('ranked_match_results')
    .select('id', { count: 'exact', head: true })
    .eq('match_id', matchId);

  if ((existingResults ?? 0) > 0) {
    return jsonResponse({ ok: true, alreadyFinalized: true });
  }

  const userIds = players.map((p) => p.userId);
  const { data: profiles } = await admin
    .from('ranked_profiles')
    .select('*')
    .eq('season_id', season.id)
    .in('user_id', userIds);

  const profileMap = new Map((profiles ?? []).map((rp) => [rp.user_id, rp]));
  const roomAvgMmr =
    players.reduce((sum, p) => sum + (profileMap.get(p.userId)?.mmr ?? 1000), 0) /
    players.length;
  const avgRounds =
    players.reduce((sum, p) => sum + p.roundsSurvived, 0) / players.length;

  const resultsSummary = [];
  const N = players.length;

  for (const p of players) {
    const rp = profileMap.get(p.userId) ?? {
      user_id: p.userId,
      season_id: season.id,
      mmr: 1000,
      tier: 'unranked',
      division: null,
      lp: 0,
      placement_games_left: 10,
      peak_tier: null,
      peak_division: null,
      peak_lp: 0,
      demotion_shield_games: 0,
      wins: 0,
      losses: 0,
      abandon_count: 0,
    };

    const effectivePlacement = p.abandoned ? N : clamp(p.placement, 1, N);
    const score = (N - effectivePlacement) / (N - 1);
    const baseLp = -22 + 47 * score;

    const perfMod = p.abandoned
      ? -10
      : clamp(
          Math.min(5, p.kills * 2.2) +
            clamp((p.roundsSurvived - avgRounds) * 1.5, -3, 3) +
            (clamp(p.readingAccuracy, 0, 1) - 0.35) * 6 +
            p.afkOrNoAimDeaths * -4,
          -10,
          10
        );

    const pre = baseLp + perfMod;
    const normDiff = clamp((roomAvgMmr - rp.mmr) / 400, -1, 1);
    const mmrMult = clamp(pre >= 0 ? 1 + normDiff * 0.3 : 1 - normDiff * 0.3, 0.7, 1.3);
    const lpDelta = clamp(Math.round(pre * mmrMult), -35, 40) + (p.abandoned ? -10 : 0);

    const expected = 1 / (1 + Math.pow(10, (roomAvgMmr - rp.mmr) / 400));
    const kFactor = rp.placement_games_left > 0 ? 64 : 32;
    const mmrAfter = Number((rp.mmr + kFactor * (score - expected)).toFixed(1));

    let tierAfter = rp.tier as string;
    let divAfter = rp.division as number | null;
    let lpAfter = rp.lp as number;
    let shieldAfter = rp.demotion_shield_games as number;
    let placementsLeftAfter = rp.placement_games_left as number;

    if (placementsLeftAfter > 0) {
      placementsLeftAfter -= 1;
      if (placementsLeftAfter === 0) {
        const eff = Math.min(clamp(Math.round((mmrAfter - 600) * 1.75), 0, 1499), 1450);
        const tIdx = Math.min(DIVISION_TIERS.length - 1, Math.floor(eff / 400));
        tierAfter = DIVISION_TIERS[tIdx];
        divAfter = 4 - Math.min(3, Math.floor((eff - tIdx * 400) / 100));
        lpAfter = eff % 100;
        shieldAfter = 3;
      }
    } else {
      const hasDivs = DIVISION_TIERS.includes(tierAfter);
      if (lpDelta >= 0) {
        lpAfter += lpDelta;
        if (hasDivs && lpAfter >= 100) {
          lpAfter -= 100;
          shieldAfter = 3;
          if ((divAfter ?? 4) > 1) {
            divAfter = (divAfter ?? 4) - 1;
          } else {
            const idx = DIVISION_TIERS.indexOf(tierAfter);
            if (idx < DIVISION_TIERS.length - 1) {
              tierAfter = DIVISION_TIERS[idx + 1];
              divAfter = 4;
            } else {
              tierAfter = 'obsidiana';
              divAfter = null;
            }
          }
        }
      } else if (lpAfter === 0) {
        if (shieldAfter > 0) {
          shieldAfter -= 1;
        } else if (tierAfter === 'obsidiana' || tierAfter === 'diamante_rojo') {
          tierAfter = 'diamante';
          divAfter = 1;
          lpAfter = 75;
        } else if ((divAfter ?? 4) < 4) {
          divAfter = (divAfter ?? 4) + 1;
          lpAfter = 75;
        } else {
          const idx = DIVISION_TIERS.indexOf(tierAfter);
          if (idx > 0) {
            tierAfter = DIVISION_TIERS[idx - 1];
            divAfter = 1;
            lpAfter = 75;
          } else {
            tierAfter = 'madera';
            divAfter = 4;
            lpAfter = 0;
          }
        }
      } else {
        lpAfter = Math.max(0, lpAfter + lpDelta);
      }
    }

    const newAbs = absoluteRating(tierAfter, divAfter, lpAfter);
    const oldPeakAbs = rp.peak_tier
      ? absoluteRating(rp.peak_tier, rp.peak_division, rp.peak_lp)
      : -1;

    const banMinutes = p.abandoned
      ? BAN_MINUTES[Math.min(rp.abandon_count ?? 0, BAN_MINUTES.length - 1)]
      : 0;

    await admin.from('ranked_profiles').upsert({
      user_id: p.userId,
      season_id: season.id,
      mmr: mmrAfter,
      tier: tierAfter,
      division: divAfter,
      lp: lpAfter,
      placement_games_left: placementsLeftAfter,
      peak_tier: newAbs > oldPeakAbs && tierAfter !== 'unranked' ? tierAfter : rp.peak_tier,
      peak_division: newAbs > oldPeakAbs && tierAfter !== 'unranked' ? divAfter : rp.peak_division,
      peak_lp: newAbs > oldPeakAbs && tierAfter !== 'unranked' ? lpAfter : rp.peak_lp,
      demotion_shield_games: shieldAfter,
      wins: (rp.wins ?? 0) + (p.wonMatch ? 1 : 0),
      losses: (rp.losses ?? 0) + (p.wonMatch ? 0 : 1),
      abandon_count: (rp.abandon_count ?? 0) + (p.abandoned ? 1 : 0),
      queue_ban_until:
        banMinutes > 0 ? new Date(Date.now() + banMinutes * 60_000).toISOString() : rp.queue_ban_until,
      last_ranked_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });

    await admin.from('ranked_match_results').insert({
      match_id: matchId,
      user_id: p.userId,
      season_id: season.id,
      placement: Math.round(effectivePlacement),
      lp_before: rp.lp,
      lp_after: lpAfter,
      lp_delta: lpDelta,
      tier_before: rp.tier,
      division_before: rp.division,
      tier_after: tierAfter,
      division_after: divAfter,
      mmr_before: rp.mmr,
      mmr_after: mmrAfter,
      abandoned: p.abandoned,
      performance: {
        baseLp,
        perfMod,
        mmrMult,
        kills: p.kills,
        roundsSurvived: p.roundsSurvived,
        readingAccuracy: p.readingAccuracy,
      },
    });

    if (tierAfter !== 'unranked') {
      await admin.from('rank_history').insert({
        user_id: p.userId,
        season_id: season.id,
        tier: tierAfter,
        division: divAfter,
        lp: lpAfter,
        absolute_rating: newAbs,
      });
    }

    resultsSummary.push({
      userId: p.userId,
      lpDelta,
      tierAfter,
      divisionAfter: divAfter,
      lpAfter,
    });
  }

  return jsonResponse({ ok: true, ranked: true, results: resultsSummary });
});
