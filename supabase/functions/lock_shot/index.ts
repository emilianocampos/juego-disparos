import { corsHeaders, jsonResponse } from '../_shared/cors.ts';
import {
  broadcastEvent,
  checkRateLimit,
  getAdminClient,
  getAuthenticatedUser,
} from '../_shared/supabase.ts';
import { isPointInsideOctagon } from '../_shared/raycast.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  const user = await getAuthenticatedUser(req);
  if (!user) return jsonResponse({ error: 'No autenticado' }, 401);
  if (!checkRateLimit(`lock:${user.id}`, 10, 5000)) {
    return jsonResponse({ error: 'Rate limit excedido' }, 429);
  }

  const body = await req.json().catch(() => null);
  if (!body || !body.roundId || typeof body.x !== 'number' || typeof body.z !== 'number' || typeof body.angle !== 'number') {
    return jsonResponse({ error: 'Payload inválido' }, 400);
  }

  const { roundId, x, z, angle } = body as {
    roundId: string;
    x: number;
    z: number;
    angle: number;
  };

  if (!Number.isFinite(x) || !Number.isFinite(z) || !Number.isFinite(angle)) {
    return jsonResponse({ error: 'Coordenadas inválidas' }, 400);
  }

  const admin = getAdminClient();

  const { data: round } = await admin
    .from('rounds')
    .select('*, matches(id, room_id)')
    .eq('id', roundId)
    .single();

  if (!round || round.resolved_at) {
    return jsonResponse({ error: 'La ronda ya fue resuelta o no existe' }, 409);
  }

  const roomId = round.matches.room_id as string;

  // Validate player is alive in this room
  const { data: rp } = await admin
    .from('room_players')
    .select('is_alive')
    .eq('room_id', roomId)
    .eq('user_id', user.id)
    .maybeSingle();

  if (!rp || !rp.is_alive) {
    return jsonResponse({ error: 'No estás vivo en esta partida' }, 403);
  }

  // Anti-cheat 1: position must be inside the active octagonal floor
  const activeRadius = Number(round.floor_state?.activeRadius ?? 48);
  if (!isPointInsideOctagon(x, z, activeRadius)) {
    return jsonResponse({ error: 'Posición fuera del piso activo' }, 400);
  }

  // Anti-cheat 2: plausible movement speed from round spawn
  const spawn = round.floor_state?.spawns?.[user.id];
  if (spawn) {
    const movedDist = Math.hypot(x - spawn.x, z - spawn.z);
    // Max possible movement during 4s show + 12s hide at 13.5 u/s + generous latency margin
    const maxPlausibleDist = 13.5 * 18;
    if (movedDist > maxPlausibleDist) {
      return jsonResponse({ error: 'Movimiento fuera de rango plausible' }, 400);
    }
  }

  // Save hidden lock (RLS prevents any rival from reading before resolved_at)
  const { error: lockErr } = await admin.from('locks').upsert(
    {
      round_id: roundId,
      user_id: user.id,
      x,
      z,
      angle,
      locked_at: new Date().toISOString(),
    },
    { onConflict: 'round_id,user_id' }
  );

  if (lockErr) {
    return jsonResponse({ error: 'Error guardando disparo' }, 500);
  }

  // Broadcast ONLY userId (never position or angle!)
  await broadcastEvent(`room:${roomId}`, 'player_locked', {
    roundId,
    userId: user.id,
  });

  // Check if all alive players locked
  const { count: aliveCount } = await admin
    .from('room_players')
    .select('user_id', { count: 'exact', head: true })
    .eq('room_id', roomId)
    .eq('is_alive', true);

  const { count: lockCount } = await admin
    .from('locks')
    .select('id', { count: 'exact', head: true })
    .eq('round_id', roundId);

  const allLocked = aliveCount !== null && lockCount !== null && lockCount >= aliveCount;

  return jsonResponse({
    ok: true,
    allLocked,
    serverNowMs: Date.now(),
  });
});
