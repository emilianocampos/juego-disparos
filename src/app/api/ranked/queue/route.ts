import { NextResponse } from 'next/server';
import { createClient as createServerSupabase } from '@/lib/supabase/server';
import { getAdminClient } from '@/lib/supabase/admin';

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

    // Check on BOTH join & poll if another queued player just matched us into an active Ranked room
    const ninetySecAgo = new Date(Date.now() - 90_000).toISOString();
    const { data: recentMembership } = await admin
      .from('room_players')
      .select('room_id, is_alive, rooms!inner(id, code, is_ranked, status, created_at)')
      .eq('user_id', user.id)
      .gte('joined_at', ninetySecAgo)
      .order('joined_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    const roomInfo = recentMembership?.rooms as unknown as
      | { id: string; code: string; is_ranked: boolean; status: string }
      | undefined;

    if (
      roomInfo?.is_ranked &&
      (roomInfo.status === 'lobby' ||
        (roomInfo.status === 'playing' && recentMembership?.is_alive))
    ) {
      await admin.from('matchmaking_queue').delete().eq('user_id', user.id);
      return NextResponse.json({
        matched: true,
        roomId: roomInfo.id,
        roomCode: roomInfo.code,
      });
    }

    // Ensure an active season exists (auto-seed Season 1 if missing)
    let { data: season } = await admin
      .from('seasons')
      .select('id')
      .eq('is_active', true)
      .maybeSingle();

    if (!season) {
      const { data: createdSeason } = await admin
        .from('seasons')
        .upsert(
          {
            name: 'Temporada 1: Génesis Neón',
            starts_at: new Date().toISOString(),
            ends_at: new Date(Date.now() + 56 * 24 * 3600 * 1000).toISOString(),
            is_active: true,
          },
          { onConflict: 'name' }
        )
        .select('id')
        .maybeSingle();
      season = createdSeason;
    }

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
    const nowIso = new Date().toISOString();

    if (action === 'join') {
      await admin.from('matchmaking_queue').upsert({
        user_id: user.id,
        mmr: myMmr,
        tier: myTier,
        joined_at: nowIso,
        updated_at: nowIso,
        search_window: 120,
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
        const nextWindow = Math.min(800, 120 + Math.floor(elapsedSec / 8) * 90);
        await admin
          .from('matchmaking_queue')
          .update({ search_window: nextWindow, updated_at: nowIso })
          .eq('user_id', user.id);
      } else {
        // Re-insert if cleaned up while still polling
        await admin.from('matchmaking_queue').upsert({
          user_id: user.id,
          mmr: myMmr,
          tier: myTier,
          joined_at: nowIso,
          updated_at: nowIso,
          search_window: 150,
        });
      }
    }

    // Clean up abandoned queue entries (> 45s without poll heartbeat)
    const staleCutoff = new Date(Date.now() - 45_000).toISOString();
    await admin.from('matchmaking_queue').delete().lt('updated_at', staleCutoff);

    // Fetch all live players currently searching for a ranked match
    const { data: queueRows } = await admin
      .from('matchmaking_queue')
      .select('*')
      .order('joined_at', { ascending: true });

    const me = queueRows?.find((q) => q.user_id === user.id);
    if (!me || !queueRows) {
      return NextResponse.json({ matched: false, queueSize: 0 });
    }

    const myElapsedSec = Math.floor(
      (Date.now() - new Date(me.joined_at).getTime()) / 1000
    );

    const candidates = queueRows.filter((other) => {
      if (other.user_id === me.user_id) return true;
      const allowedDiff = Math.max(me.search_window, other.search_window);
      // After 20s in queue, relax tier adjacency up to 2 tiers so small player pools still find games
      const tierOk =
        myElapsedSec >= 20
          ? Math.abs(TIER_ORDER.indexOf(me.tier) - TIER_ORDER.indexOf(other.tier)) <= 2 ||
            me.tier === 'unranked' ||
            other.tier === 'unranked'
          : tiersCompatible(me.tier, other.tier);
      return Math.abs(other.mmr - me.mmr) <= allowedDiff && tierOk;
    });

    if (candidates.length >= 2) {
      const selected = candidates.slice(0, 8);
      const selectedIds = selected.map((p) => p.user_id as string);

      // Atomic claim: delete selected players from queue and verify at least 2 were still unclaimed
      const { data: claimedRows } = await admin
        .from('matchmaking_queue')
        .delete()
        .in('user_id', selectedIds)
        .select('user_id, mmr, tier, joined_at, search_window');

      const claimedIds = (claimedRows ?? []).map((r) => r.user_id as string);

      if (claimedIds.length < 2) {
        // Concurrent request already claimed them; restore single leftover if needed
        if (claimedRows && claimedRows.length === 1) {
          await admin.from('matchmaking_queue').upsert({
            ...claimedRows[0],
            updated_at: new Date().toISOString(),
          });
        }
        return NextResponse.json({ matched: false, queueSize: 1 });
      }

      const code = generateRankedCode();
      const { data: room, error: roomErr } = await admin
        .from('rooms')
        .insert({
          code,
          name: `Ranked #${code.slice(2)}`,
          is_public: false,
          is_ranked: true,
          host_id: claimedIds[0],
          max_players: claimedIds.length,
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

      // Insert with is_ready: false — each client auto-marks Ready upon connecting to /room/[code]
      // so Round 1 never starts before all matched browsers have loaded the 3D arena!
      await admin.from('room_players').insert(
        claimedIds.map((uid) => ({
          room_id: room.id,
          user_id: uid,
          is_ready: false,
          is_alive: true,
        }))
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
          messages: claimedIds.map((uid) => ({
            topic: `ranked-user:${uid}`,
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
      totalSearching: queueRows.length,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Error en la cola ranked' },
      { status: 500 }
    );
  }
}
