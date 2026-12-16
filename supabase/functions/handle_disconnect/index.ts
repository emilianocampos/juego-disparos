import { corsHeaders, jsonResponse } from '../_shared/cors.ts';
import { getAdminClient, getAuthenticatedUser } from '../_shared/supabase.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  const user = await getAuthenticatedUser(req);
  if (!user) return jsonResponse({ error: 'No autenticado' }, 401);

  const { roomId, action = 'reconnect' } = await req.json().catch(() => ({}));
  if (!roomId) return jsonResponse({ error: 'roomId requerido' }, 400);

  const admin = getAdminClient();

  if (action === 'disconnect') {
    await admin
      .from('room_players')
      .update({ disconnected_at: new Date().toISOString() })
      .eq('room_id', roomId)
      .eq('user_id', user.id);
    return jsonResponse({ ok: true });
  }

  // Eliminate anyone disconnected > 15s
  const cutoffIso = new Date(Date.now() - 15_000).toISOString();
  await admin
    .from('room_players')
    .update({ is_alive: false })
    .eq('room_id', roomId)
    .eq('is_alive', true)
    .lt('disconnected_at', cutoffIso);

  // Clear caller's disconnected_at
  await admin
    .from('room_players')
    .update({ disconnected_at: null })
    .eq('room_id', roomId)
    .eq('user_id', user.id);

  // Fetch latest active match & round for reconnection (never leaking rival locks!)
  const { data: match } = await admin
    .from('matches')
    .select('id, is_ranked, ended_at, winner_id')
    .eq('room_id', roomId)
    .order('started_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  let latestRound = null;
  if (match) {
    const { data: r } = await admin
      .from('rounds')
      .select('id, round_number, seed, phase, floor_state, result, resolved_at')
      .eq('match_id', match.id)
      .order('round_number', { ascending: false })
      .limit(1)
      .maybeSingle();
    latestRound = r;
  }

  return jsonResponse({
    ok: true,
    serverNowMs: Date.now(),
    match,
    latestRound,
  });
});
