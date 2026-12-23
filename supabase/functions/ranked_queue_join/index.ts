import { corsHeaders, jsonResponse } from '../_shared/cors.ts';
import {
  broadcastEvent,
  checkRateLimit,
  getAdminClient,
  getAuthenticatedUser,
} from '../_shared/supabase.ts';

const TIER_ORDER = [
  'unranked',
  'madera',
  'bronce',
  'plata',
  'oro',
  'platino',
  'diamante',
  'obsidiana',
  'diamante_rojo',
];

function tiersCompatible(tierA: string, tierB: string): boolean {
  if (
    (tierA === 'obsidiana' || tierA === 'diamante_rojo') &&
    (tierB === 'obsidiana' || tierB === 'diamante_rojo')
  ) {
    return true;
  }
  if (tierA === 'unranked' || tierB === 'unranked') return true;
  const idxA = TIER_ORDER.indexOf(tierA);
  const idxB = TIER_ORDER.indexOf(tierB);
  return Math.abs(idxA - idxB) <= 1;
}

function generateRankedCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = 'RK';
  for (let i = 0; i < 5; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  const user = await getAuthenticatedUser(req);
  if (!user) return jsonResponse({ error: 'No autenticado' }, 401);
  if (!checkRateLimit(`queue:${user.id}`, 15, 10000)) {
    return jsonResponse({ error: 'Demasiadas solicitudes, esperá unos segundos.' }, 429);
  }

  const { action = 'join', targetPlayers: rawTargetPlayers } = await req
    .json()
    .catch(() => ({}));
  const targetPlayers = Math.max(
    3,
    Math.min(8, Math.round(Number(rawTargetPlayers) || 3))
  );
  const admin = getAdminClient();

  if (action === 'leave') {
    await admin.from('matchmaking_queue').delete().eq('user_id', user.id);
    return jsonResponse({ left: true });
  }

  // Active season
  const { data: season } = await admin
    .from('seasons')
    .select('id')
    .eq('is_active', true)
    .single();

  if (!season) {
    return jsonResponse({ error: 'No hay una temporada ranked activa.' }, 400);
  }

  // Ensure ranked profile exists
  let { data: rankedProfile } = await admin
    .from('ranked_profiles')
    .select('*')
    .eq('user_id', user.id)
    .eq('season_id', season.id)
    .maybeSingle();

  if (!rankedProfile) {
    const { data: inserted } = await admin
      .from('ranked_profiles')
      .insert({ user_id: user.id, season_id: season.id })
      .select('*')
      .single();
    rankedProfile = inserted;
  }

  if (
    rankedProfile?.queue_ban_until &&
    new Date(rankedProfile.queue_ban_until).getTime() > Date.now()
  ) {
    return jsonResponse({
      error: `Tenés sanción activa por abandono hasta ${new Date(rankedProfile.queue_ban_until).toLocaleTimeString('es-AR')}.`,
    });
  }

  const myMmr = rankedProfile?.mmr ?? 1000;
  const myBaseTier = rankedProfile?.tier ?? 'unranked';
  const encodedTier = `${myBaseTier}:${targetPlayers}`;
  const parseTier = (raw: string) => {
    const [b = 'unranked', c] = String(raw ?? 'unranked').split(':');
    const n = Math.round(Number(c));
    return {
      baseTier: TIER_ORDER.includes(b) ? b : 'unranked',
      targetPlayers: Number.isFinite(n) ? Math.max(3, Math.min(8, n)) : 3,
    };
  };

  if (action === 'join') {
    await admin.from('matchmaking_queue').upsert({
      user_id: user.id,
      mmr: myMmr,
      tier: encodedTier,
      joined_at: new Date().toISOString(),
      search_window: 100,
    });
  } else {
    // Expand search window every 10s
    const { data: existing } = await admin
      .from('matchmaking_queue')
      .select('joined_at')
      .eq('user_id', user.id)
      .maybeSingle();

    if (existing) {
      const elapsedSec = Math.floor(
        (Date.now() - new Date(existing.joined_at).getTime()) / 1000
      );
      const nextWindow = Math.min(500, 100 + Math.floor(elapsedSec / 10) * 75);
      await admin
        .from('matchmaking_queue')
        .update({ search_window: nextWindow, updated_at: new Date().toISOString() })
        .eq('user_id', user.id);
    }
  }

  // Fetch queue & attempt to form a match (strict min 3 players, matching chosen room size)
  const { data: queueRows } = await admin
    .from('matchmaking_queue')
    .select('*')
    .order('joined_at', { ascending: true });

  const me = queueRows?.find((q) => q.user_id === user.id);
  if (!me || !queueRows) {
    return jsonResponse({ matched: false });
  }

  const meParsed = parseTier(me.tier);
  const requiredPlayers = Math.max(3, meParsed.targetPlayers);

  const candidates = queueRows.filter((other) => {
    if (other.user_id === me.user_id) return true;
    const otherParsed = parseTier(other.tier);
    if (otherParsed.targetPlayers !== requiredPlayers) return false;
    const allowedDiff = Math.max(me.search_window, other.search_window);
    return (
      Math.abs(other.mmr - me.mmr) <= allowedDiff &&
      tiersCompatible(meParsed.baseTier, otherParsed.baseTier)
    );
  });

  if (candidates.length >= requiredPlayers) {
    const selected = candidates.slice(0, requiredPlayers);
    const code = generateRankedCode();

    const { data: room, error: roomErr } = await admin
      .from('rooms')
      .insert({
        code,
        name: `Ranked #${code.slice(2)}`,
        is_public: false,
        is_ranked: true,
        host_id: selected[0].user_id,
        max_players: selected.length,
        status: 'lobby',
        settings: { showSeconds: 4, hideSeconds: 7, hitboxRadius: 0.65 },
      })
      .select('id, code')
      .single();

    if (roomErr || !room) {
      return jsonResponse({ error: 'No se pudo armar la sala ranked.' }, 500);
    }

    await admin.from('room_players').insert(
      selected.map((p) => ({
        room_id: room.id,
        user_id: p.user_id,
        is_ready: true,
        is_alive: true,
      }))
    );

    await admin
      .from('matchmaking_queue')
      .delete()
      .in(
        'user_id',
        selected.map((p) => p.user_id)
      );

    await Promise.all(
      selected.map((p) =>
        broadcastEvent(`ranked-user:${p.user_id}`, 'match_found', {
          roomId: room.id,
          roomCode: room.code,
        })
      )
    );

    return jsonResponse({ matched: true, roomId: room.id, roomCode: room.code });
  }

  return jsonResponse({ matched: false, queueSize: candidates.length });
});
