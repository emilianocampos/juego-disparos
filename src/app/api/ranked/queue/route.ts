import { NextResponse } from 'next/server';
import { createClient as createSupabaseAdmin } from '@supabase/supabase-js';
import { createClient as createServerSupabase } from '@/lib/supabase/server';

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
  return Math.abs(TIER_ORDER.indexOf(tierA) - TIER_ORDER.indexOf(tierB)) <= 1;
}

function generateRankedCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = 'RK';
  for (let i = 0; i < 5; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

function getAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    throw new Error('Faltan credenciales de servidor Supabase.');
  }
  return createSupabaseAdmin(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export async function POST(request: Request) {
  try {
    const supabase = await createServerSupabase();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
    }

    const { action = 'join' } = (await request.json().catch(() => ({}))) as {
      action?: 'join' | 'poll' | 'leave';
    };

    const admin = getAdminClient();

    if (action === 'leave') {
      await admin.from('matchmaking_queue').delete().eq('user_id', user.id);
      return NextResponse.json({ left: true });
    }

    // Check if another queued player just matched us into a fresh ranked room (last 2 min)
    if (action === 'poll') {
      const twoMinAgo = new Date(Date.now() - 120_000).toISOString();
      const { data: recentMembership } = await admin
        .from('room_players')
        .select('room_id, rooms!inner(id, code, is_ranked, status, created_at)')
        .eq('user_id', user.id)
        .gte('joined_at', twoMinAgo)
        .order('joined_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      const roomInfo = recentMembership?.rooms as unknown as
        | { id: string; code: string; is_ranked: boolean; status: string }
        | undefined;

      if (roomInfo?.is_ranked && roomInfo.status !== 'finished') {
        await admin.from('matchmaking_queue').delete().eq('user_id', user.id);
        return NextResponse.json({
          matched: true,
          roomId: roomInfo.id,
          roomCode: roomInfo.code,
        });
      }
    }

    // Active season
    const { data: season } = await admin
      .from('seasons')
      .select('id')
      .eq('is_active', true)
      .single();

    if (!season) {
      return NextResponse.json(
        { error: 'No hay una temporada ranked activa. Ejecutá migrations_all.sql en Supabase.' },
        { status: 400 }
      );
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
      return NextResponse.json({
        error: `Sanción activa por abandono hasta ${new Date(rankedProfile.queue_ban_until).toLocaleTimeString('es-AR')}.`,
      });
    }

    const myMmr = rankedProfile?.mmr ?? 1000;
    const myTier = rankedProfile?.tier ?? 'unranked';

    if (action === 'join') {
      await admin.from('matchmaking_queue').upsert({
        user_id: user.id,
        mmr: myMmr,
        tier: myTier,
        joined_at: new Date().toISOString(),
        search_window: 100,
      });
    } else {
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

    // Clean up stale queue entries (> 3 minutes without poll)
    const staleCutoff = new Date(Date.now() - 180_000).toISOString();
    await admin.from('matchmaking_queue').delete().lt('updated_at', staleCutoff);

    // Fetch all players currently searching for a ranked match
    const { data: queueRows } = await admin
      .from('matchmaking_queue')
      .select('*')
      .order('joined_at', { ascending: true });

    const me = queueRows?.find((q) => q.user_id === user.id);
    if (!me || !queueRows) {
      return NextResponse.json({ matched: false, queueSize: 0 });
    }

    const candidates = queueRows.filter((other) => {
      if (other.user_id === me.user_id) return true;
      const allowedDiff = Math.max(me.search_window, other.search_window);
      return (
        Math.abs(other.mmr - me.mmr) <= allowedDiff &&
        tiersCompatible(me.tier, other.tier)
      );
    });

    // Pair as soon as 2+ real players who clicked "Buscar partida" are compatible!
    if (candidates.length >= 2) {
      const selected = candidates.slice(0, 8);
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
          settings: { showSeconds: 4, hideSeconds: 12, hitboxRadius: 0.65 },
        })
        .select('id, code')
        .single();

      if (roomErr || !room) {
        return NextResponse.json(
          { error: 'No se pudo armar la sala ranked.' },
          { status: 500 }
        );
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

      // Notify all matched players via Realtime Broadcast REST API
      const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
      const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;
      await fetch(`${url}/realtime/v1/api/broadcast`, {
        method: 'POST',
        headers: {
          apikey: serviceKey,
          Authorization: `Bearer ${serviceKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          messages: selected.map((p) => ({
            topic: `ranked-user:${p.user_id}`,
            event: 'match_found',
            payload: { roomId: room.id, roomCode: room.code },
          })),
        }),
      }).catch(() => {});

      return NextResponse.json({
        matched: true,
        roomId: room.id,
        roomCode: room.code,
      });
    }

    return NextResponse.json({
      matched: false,
      queueSize: candidates.length,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Error en la cola ranked' },
      { status: 500 }
    );
  }
}
