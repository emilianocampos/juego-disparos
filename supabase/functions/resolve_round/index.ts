import { corsHeaders, jsonResponse } from '../_shared/cors.ts';
import {
  broadcastEvent,
  checkRateLimit,
  getAdminClient,
  getAuthenticatedUser,
} from '../_shared/supabase.ts';
import {
  generateSpawnPositions,
  getActiveRadiusForRound,
  resolveRoundHits,
  type PlayerLockInput,
} from '../_shared/raycast.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  const user = await getAuthenticatedUser(req);
  if (!user) return jsonResponse({ error: 'No autenticado' }, 401);
  if (!checkRateLimit(`resolve:${user.id}`, 8, 5000)) {
    return jsonResponse({ error: 'Rate limit excedido' }, 429);
  }

  const { roundId } = await req.json().catch(() => ({}));
  if (!roundId) return jsonResponse({ error: 'roundId requerido' }, 400);

  const admin = getAdminClient();

  const { data: round } = await admin
    .from('rounds')
    .select('*, matches(id, room_id, is_ranked)')
    .eq('id', roundId)
    .single();

  if (!round) return jsonResponse({ error: 'Ronda no encontrada' }, 404);
  if (round.resolved_at) {
    return jsonResponse({ alreadyResolved: true, result: round.result });
  }

  const roomId = round.matches.room_id as string;
  const matchId = round.matches.id as string;

  const { data: room } = await admin
    .from('rooms')
    .select('settings')
    .eq('id', roomId)
    .single();

  const { data: alivePlayers } = await admin
    .from('room_players')
    .select('user_id, score_in_match')
    .eq('room_id', roomId)
    .eq('is_alive', true);

  const { data: existingLocks } = await admin
    .from('locks')
    .select('user_id, x, z, angle')
    .eq('round_id', roundId);

  const lockMap = new Map<string, PlayerLockInput>();
  for (const l of existingLocks ?? []) {
    lockMap.set(l.user_id, {
      userId: l.user_id,
      x: l.x,
      z: l.z,
      angle: l.angle,
    });
  }

  // Only allow early resolve if all alive players locked OR hide timer expired
  const hideEndsAtMs = Number(round.floor_state?.hideEndsAtMs ?? 0);
  const timerExpired = Date.now() >= hideEndsAtMs - 500;
  const allLocked = (alivePlayers ?? []).every((p) => lockMap.has(p.user_id));

  if (!allLocked && !timerExpired) {
    return jsonResponse({ error: 'Todavía quedan jugadores por disparar' }, 409);
  }

  // Auto-lock any alive player who timed out using their spawn position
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

  const allLocks = Array.from(lockMap.values());
  const hitboxRadius = Number(room?.settings?.hitboxRadius ?? 0.65);
  const resolution = resolveRoundHits(allLocks, hitboxRadius);

  // Atomically mark round resolved (guard against race condition)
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
    return jsonResponse({ alreadyResolved: true });
  }

  // Mark eliminated players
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
  const revealDurationMs = 4500;
  const revealEndsAtMs = serverNowMs + revealDurationMs;

  if (survivors.length <= 1) {
    const winnerId = survivors.length === 1 ? survivors[0] : null;
    const isTie = survivors.length === 0;

    await admin
      .from('matches')
      .update({ ended_at: new Date().toISOString(), winner_id: winnerId })
      .eq('id', matchId);

    await admin.from('rooms').update({ status: 'finished' }).eq('id', roomId);
    await admin.from('room_players').delete().eq('room_id', roomId);

    await broadcastEvent(`room:${roomId}`, 'reveal', {
      serverNowMs,
      roundId,
      roundNumber: round.round_number,
      locks: allLocks,
      resolution,
      revealEndsAtMs,
      matchEnded: true,
      winnerId,
      isTie,
    });

    // Delete finished room immediately so no stale rooms remain
    await admin.from('room_players').delete().eq('room_id', roomId);
    await admin.from('rooms').delete().eq('id', roomId);
    await admin.from('rooms').delete().eq('status', 'finished');

    return jsonResponse({ ok: true, matchEnded: true, winnerId, isTie });
  }

  // Prepare next round
  const nextRoundNumber = round.round_number + 1;
  const nextSeed = Math.floor(Math.random() * 2_000_000_000);
  const nextActiveRadius = getActiveRadiusForRound(nextRoundNumber);
  const nextSpawns = generateSpawnPositions(survivors, nextActiveRadius, nextSeed);
  const showSeconds = Number(room?.settings?.showSeconds ?? 4);
  const hideSeconds = Number(room?.settings?.hideSeconds ?? 12);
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
        showEndsAtMs: nextShowEndsAtMs,
        hideEndsAtMs: nextHideEndsAtMs,
      },
    })
    .select('id')
    .single();

  await broadcastEvent(`room:${roomId}`, 'reveal', {
    serverNowMs,
    roundId,
    roundNumber: round.round_number,
    locks: allLocks,
    resolution,
    revealEndsAtMs,
    matchEnded: false,
    nextRound: {
      roundId: nextRound.id,
      roundNumber: nextRoundNumber,
      seed: nextSeed,
      activeRadius: nextActiveRadius,
      spawns: nextSpawns,
      showEndsAtMs: nextShowEndsAtMs,
      hideEndsAtMs: nextHideEndsAtMs,
    },
  });

  return jsonResponse({ ok: true, matchEnded: false, nextRoundId: nextRound.id });
});
