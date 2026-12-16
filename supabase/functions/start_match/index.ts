import { corsHeaders, jsonResponse } from '../_shared/cors.ts';
import {
  broadcastEvent,
  checkRateLimit,
  getAdminClient,
  getAuthenticatedUser,
} from '../_shared/supabase.ts';
import { generateSpawnPositions, getActiveRadiusForRound } from '../_shared/raycast.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  const user = await getAuthenticatedUser(req);
  if (!user) return jsonResponse({ error: 'No autenticado' }, 401);
  if (!checkRateLimit(`start:${user.id}`, 5, 5000)) {
    return jsonResponse({ error: 'Rate limit excedido' }, 429);
  }

  const { roomId } = await req.json().catch(() => ({}));
  if (!roomId) return jsonResponse({ error: 'roomId requerido' }, 400);

  const admin = getAdminClient();

  const { data: room } = await admin
    .from('rooms')
    .select('*')
    .eq('id', roomId)
    .single();

  if (!room) return jsonResponse({ error: 'Sala no encontrada' }, 404);
  if (!room.is_ranked && room.host_id !== user.id) {
    return jsonResponse({ error: 'Solo el host puede iniciar la partida' }, 403);
  }

  const { data: players } = await admin
    .from('room_players')
    .select('user_id, profiles(username, avatar)')
    .eq('room_id', roomId);

  if (!players || players.length < 2) {
    return jsonResponse({ error: 'Se necesitan al menos 2 jugadores para iniciar' }, 400);
  }

  // Create match
  const { data: match, error: matchErr } = await admin
    .from('matches')
    .insert({
      room_id: roomId,
      is_ranked: room.is_ranked,
    })
    .select('*')
    .single();

  if (matchErr || !match) {
    return jsonResponse({ error: 'Error creando la partida' }, 500);
  }

  // Reset alive status & score
  await admin
    .from('room_players')
    .update({ is_alive: true, score_in_match: 0, disconnected_at: null })
    .eq('room_id', roomId);

  await admin.from('rooms').update({ status: 'playing' }).eq('id', roomId);

  const seed = Math.floor(Math.random() * 2_000_000_000);
  const showSeconds = Number(room.settings?.showSeconds ?? 4);
  const hideSeconds = Number(room.settings?.hideSeconds ?? 12);
  const serverNowMs = Date.now();
  const showEndsAtMs = serverNowMs + showSeconds * 1000;
  const hideEndsAtMs = showEndsAtMs + hideSeconds * 1000;

  const userIds = players.map((p) => p.user_id);
  const activeRadius = getActiveRadiusForRound(1);
  const spawns = generateSpawnPositions(userIds, activeRadius, seed);

  const { data: round } = await admin
    .from('rounds')
    .insert({
      match_id: match.id,
      round_number: 1,
      seed,
      phase: 'show',
      phase_ends_at: new Date(hideEndsAtMs).toISOString(),
      floor_state: {
        activeRadius,
        spawns,
        showEndsAtMs,
        hideEndsAtMs,
      },
    })
    .select('*')
    .single();

  await broadcastEvent(`room:${roomId}`, 'match_started', {
    serverNowMs,
    matchId: match.id,
    roundId: round.id,
    roundNumber: 1,
    seed,
    activeRadius,
    spawns,
    showEndsAtMs,
    hideEndsAtMs,
  });

  return jsonResponse({
    ok: true,
    matchId: match.id,
    roundId: round.id,
    serverNowMs,
    showEndsAtMs,
    hideEndsAtMs,
  });
});
