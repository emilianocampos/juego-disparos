import { NextResponse } from 'next/server';
import { createClient as createServerSupabase } from '@/lib/supabase/server';
import { broadcastEvent, getAdminClient } from '@/lib/supabase/admin';
import {
  generateSpawnPositions,
  getActiveRadiusForRound,
} from '@/game/math/arenaGeometry';
import { GAME_CONSTANTS } from '@/game/constants';
import { resolveRoundHits, type PlayerLockInput } from '@/game/math/raycast';
import {
  generateRoundPowerUps,
  type ArenaPowerUp,
  type PlayerPowerState,
} from '@/game/powerups/powerUpTypes';
import { finalizeMatchOnServer } from '@/lib/game/finalizeMatchServer';

export async function POST(request: Request) {
  try {
    const supabase = await createServerSupabase();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: 'No autenticado' }, { status: 401 });

    const { roundId } = (await request.json().catch(() => ({}))) as { roundId?: string };
    if (!roundId) return NextResponse.json({ error: 'roundId requerido' }, { status: 400 });

    const admin = getAdminClient();

    const { data: round } = await admin
      .from('rounds')
      .select('*, matches(id, room_id, is_ranked)')
      .eq('id', roundId)
      .single();

    if (!round) return NextResponse.json({ error: 'Ronda no encontrada' }, { status: 404 });
    if (round.resolved_at) {
      return NextResponse.json({ alreadyResolved: true, result: round.result });
    }

    const matchInfo = Array.isArray(round.matches) ? round.matches[0] : round.matches;
    const roomId = matchInfo?.room_id as string;
    const matchId = matchInfo?.id as string;

    const [{ data: room }, { data: alivePlayers }, { data: existingLocks }] =
      await Promise.all([
        admin.from('rooms').select('settings').eq('id', roomId).single(),
        admin
          .from('room_players')
          .select('user_id, score_in_match')
          .eq('room_id', roomId)
          .eq('is_alive', true),
        admin.from('locks').select('user_id, x, z, angle').eq('round_id', roundId),
      ]);

    const lockMap = new Map<string, PlayerLockInput>();
    for (const l of existingLocks ?? []) {
      lockMap.set(l.user_id, {
        userId: l.user_id,
        x: l.x,
        z: l.z,
        angle: l.angle,
      });
    }

    const hideEndsAtMs = Number(round.floor_state?.hideEndsAtMs ?? 0);
    const timerExpired = Date.now() >= hideEndsAtMs - 500;
    const allLocked = (alivePlayers ?? []).every((p) => lockMap.has(p.user_id));

    if (!allLocked && !timerExpired) {
      return NextResponse.json(
        { error: 'Todavía quedan jugadores por disparar' },
        { status: 409 }
      );
    }

    const spawns = round.floor_state?.spawns ?? {};
    for (const p of alivePlayers ?? []) {
      if (!lockMap.has(p.user_id)) {
        const sp = spawns[p.user_id] ?? { x: 0, z: 0, angle: 0 };
        lockMap.set(p.user_id, {
          userId: p.user_id,
          x: sp.x,
          z: sp.z,
          angle: sp.angle,
        });
      }
    }

    const roundPowerUps = (round.floor_state?.powerUps ?? []) as ArenaPowerUp[];
    const prevPlayerBuffs = (round.floor_state?.playerBuffs ?? {}) as Record<
      string,
      PlayerPowerState
    >;

    const allLocks = Array.from(lockMap.values()).map((l) => ({
      ...l,
      hasShield: Boolean(prevPlayerBuffs[l.userId]?.hasShield),
      activeBuff: prevPlayerBuffs[l.userId]?.activeBuff ?? null,
    }));
    const hitboxRadius = Number(room?.settings?.hitboxRadius ?? 0.65);
    const resolution = resolveRoundHits(allLocks, hitboxRadius, 160, {
      powerUps: roundPowerUps,
      arenaOuterRadius: GAME_CONSTANTS.ARENA_OUTER_RADIUS,
    });

    // Atomic guard against duplicate resolution
    const { data: updatedRound } = await admin
      .from('rounds')
      .update({
        phase: 'reveal',
        result: { ...resolution, locks: allLocks },
        resolved_at: new Date().toISOString(),
      })
      .eq('id', roundId)
      .is('resolved_at', null)
      .select('id')
      .maybeSingle();

    if (!updatedRound) {
      return NextResponse.json({ alreadyResolved: true });
    }

    if (resolution.eliminatedIds.length > 0) {
      await admin
        .from('room_players')
        .update({ is_alive: false })
        .eq('room_id', roomId)
        .in('user_id', resolution.eliminatedIds);
    }

    const survivors = (alivePlayers ?? [])
      .map((p) => p.user_id)
      .filter((id) => !resolution.eliminatedIds.includes(id));

    const serverNowMs = Date.now();
    const revealEndsAtMs = serverNowMs + 4500;

    if (survivors.length <= 1) {
      const winnerId = survivors.length === 1 ? survivors[0] : null;
      const isTie = survivors.length === 0;

      const { data: allParticipants } = await admin
        .from('room_players')
        .select('user_id')
        .eq('room_id', roomId);

      await admin
        .from('matches')
        .update({ ended_at: new Date().toISOString(), winner_id: winnerId })
        .eq('id', matchId);

      // Award authoritative casual points, coins (+ Ranked LP if ranked) before deleting room
      const { rankedResults, coinRewards } = await finalizeMatchOnServer({
        matchId,
        roomId,
        isRanked: Boolean(matchInfo?.is_ranked),
        winnerId,
        isTie,
        participantIds: (allParticipants ?? []).map((p) => p.user_id as string),
      });

      await broadcastEvent(`room:${roomId}`, 'reveal', {
        serverNowMs,
        roundId,
        roundNumber: round.round_number,
        locks: allLocks,
        powerUps: roundPowerUps,
        resolution,
        revealEndsAtMs,
        matchEnded: true,
        winnerId,
        isTie,
        rankedResults,
        coinRewards,
      });

      // Delete this finished room and any leftover finished rooms immediately
      await admin.from('room_players').delete().eq('room_id', roomId);
      await admin.from('rooms').delete().eq('id', roomId);
      await admin.from('rooms').delete().eq('status', 'finished');

      return NextResponse.json({ ok: true, matchEnded: true, winnerId, isTie });
    }

    const nextRoundNumber = round.round_number + 1;
    const nextSeed = Math.floor(Math.random() * 2_000_000_000);
    const nextActiveRadius = getActiveRadiusForRound(nextRoundNumber);
    const nextSpawnList = generateSpawnPositions(
      survivors.length,
      nextActiveRadius,
      nextSeed
    );
    const nextPowerUps = generateRoundPowerUps(
      nextRoundNumber,
      nextActiveRadius,
      nextSeed
    );
    const nextSpawns: Record<string, { x: number; z: number; angle: number }> = {};
    const nextPlayerBuffs: Record<string, PlayerPowerState> = {};

    const brokenSet = new Set(resolution.shieldBrokenIds ?? []);
    survivors.forEach((id, idx) => {
      nextSpawns[id] = nextSpawnList[idx];
      nextPlayerBuffs[id] = {
        hasShield: Boolean(prevPlayerBuffs[id]?.hasShield) && !brokenSet.has(id),
        activeBuff: null,
      };
    });

    for (const col of resolution.collectedPowerUps ?? []) {
      if (!nextPlayerBuffs[col.userId]) continue;
      if (col.type === 'shield') {
        if (!brokenSet.has(col.userId)) {
          nextPlayerBuffs[col.userId].hasShield = true;
        }
      } else {
        nextPlayerBuffs[col.userId].activeBuff = col.type;
      }
    }

    const showSeconds = Number(room?.settings?.showSeconds ?? 4);
    const hideSeconds = Number(room?.settings?.hideSeconds ?? GAME_CONSTANTS.HIDE_PHASE_SECONDS);
    const nextShowEndsAtMs = revealEndsAtMs + showSeconds * 1000;
    const nextHideEndsAtMs = nextShowEndsAtMs + hideSeconds * 1000;

    const { data: nextRound } = await admin
      .from('rounds')
      .insert({
        match_id: matchId,
        round_number: nextRoundNumber,
        seed: nextSeed,
        phase: 'show',
        phase_ends_at: new Date(nextHideEndsAtMs).toISOString(),
        floor_state: {
          activeRadius: nextActiveRadius,
          spawns: nextSpawns,
          powerUps: nextPowerUps,
          playerBuffs: nextPlayerBuffs,
          showEndsAtMs: nextShowEndsAtMs,
          hideEndsAtMs: nextHideEndsAtMs,
        },
      })
      .select('id')
      .single();

    // Reveal this round's hidden powerUps now that lasers fire; keep nextRound's powerUps secret on server!
    await broadcastEvent(`room:${roomId}`, 'reveal', {
      serverNowMs,
      roundId,
      roundNumber: round.round_number,
      locks: allLocks,
      powerUps: roundPowerUps,
      resolution,
      revealEndsAtMs,
      matchEnded: false,
      nextRound: {
        roundId: nextRound?.id,
        roundNumber: nextRoundNumber,
        seed: nextSeed,
        activeRadius: nextActiveRadius,
        spawns: nextSpawns,
        playerBuffs: nextPlayerBuffs,
        showEndsAtMs: nextShowEndsAtMs,
        hideEndsAtMs: nextHideEndsAtMs,
      },
    });

    return NextResponse.json({ ok: true, matchEnded: false, nextRoundId: nextRound?.id });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Error resolviendo ronda' },
      { status: 500 }
    );
  }
}
