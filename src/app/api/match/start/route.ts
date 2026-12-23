import { NextResponse } from 'next/server';
import { createClient as createServerSupabase } from '@/lib/supabase/server';
import { broadcastEvent, getAdminClient } from '@/lib/supabase/admin';
import {
  generateSpawnPositions,
  getActiveRadiusForRound,
} from '@/game/math/arenaGeometry';
import {
  generateRoundPowerUps,
  type PlayerPowerState,
} from '@/game/powerups/powerUpTypes';

export async function POST(request: Request) {
  try {
    const supabase = await createServerSupabase();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: 'No autenticado' }, { status: 401 });

    const { roomId } = (await request.json().catch(() => ({}))) as { roomId?: string };
    if (!roomId) return NextResponse.json({ error: 'roomId requerido' }, { status: 400 });

    const admin = getAdminClient();

    const { data: room } = await admin
      .from('rooms')
      .select('*')
      .eq('id', roomId)
      .single();

    if (!room) return NextResponse.json({ error: 'Sala no encontrada' }, { status: 404 });
    if (room.status !== 'lobby') {
      return NextResponse.json({ ok: true, alreadyStarted: true });
    }
    if (!room.is_ranked && room.host_id !== user.id) {
      return NextResponse.json(
        { error: 'Solo el host puede iniciar la partida' },
        { status: 403 }
      );
    }

    const { data: players } = await admin
      .from('room_players')
      .select('user_id, is_ready')
      .eq('room_id', roomId);

    const minPlayers = room.is_ranked ? 3 : 2;
    if (!players || players.length < minPlayers) {
      return NextResponse.json(
        { error: `Se necesitan al menos ${minPlayers} jugadores para iniciar` },
        { status: 400 }
      );
    }

    // If the Host explicitly clicked Start, count the Host as ready automatically
    if (!room.is_ranked && !players.every((p) => p.is_ready || p.user_id === room.host_id)) {
      return NextResponse.json(
        { error: 'Todos los invitados en la sala deben marcar "Listo" para iniciar.' },
        { status: 400 }
      );
    }

    // Atomic guard so concurrent auto-start triggers don't create 2 matches
    const { data: claimedRoom } = await admin
      .from('rooms')
      .update({ status: 'playing' })
      .eq('id', roomId)
      .eq('status', 'lobby')
      .select('id')
      .maybeSingle();

    if (!claimedRoom) {
      return NextResponse.json({ ok: true, alreadyStarted: true });
    }

    const { data: match, error: matchErr } = await admin
      .from('matches')
      .insert({
        room_id: roomId,
        is_ranked: room.is_ranked,
      })
      .select('*')
      .single();

    if (matchErr || !match) {
      return NextResponse.json({ error: 'Error creando la partida' }, { status: 500 });
    }

    await admin
      .from('room_players')
      .update({ is_alive: true, score_in_match: 0, disconnected_at: null })
      .eq('room_id', roomId);

    await admin.from('rooms').update({ status: 'playing' }).eq('id', roomId);

    const seed = Math.floor(Math.random() * 2_000_000_000);
    const showSeconds = Number(room.settings?.showSeconds ?? 4);
    const hideSeconds = Number(room.settings?.hideSeconds ?? 7);
    const serverNowMs = Date.now();
    const showEndsAtMs = serverNowMs + showSeconds * 1000;
    const hideEndsAtMs = showEndsAtMs + hideSeconds * 1000;

    const activeRadius = getActiveRadiusForRound(1);
    const spawnList = generateSpawnPositions(players.length, activeRadius, seed);
    const powerUps = generateRoundPowerUps(1, activeRadius, seed);
    const spawns: Record<string, { x: number; z: number; angle: number }> = {};
    const playerBuffs: Record<string, PlayerPowerState> = {};
    players.forEach((p, idx) => {
      spawns[p.user_id] = spawnList[idx];
      playerBuffs[p.user_id] = { hasShield: false, activeBuff: null };
    });

    const { data: round, error: roundErr } = await admin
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
          powerUps,
          playerBuffs,
          showEndsAtMs,
          hideEndsAtMs,
        },
      })
      .select('id')
      .single();

    if (roundErr || !round) {
      return NextResponse.json({ error: 'Error creando ronda inicial' }, { status: 500 });
    }

    // Anti-cheat: do NOT broadcast hidden powerUps until REVEAL!
    await broadcastEvent(`room:${roomId}`, 'match_started', {
      serverNowMs,
      matchId: match.id,
      roundId: round.id,
      roundNumber: 1,
      seed,
      activeRadius,
      spawns,
      playerBuffs,
      showEndsAtMs,
      hideEndsAtMs,
    });
    await broadcastEvent('public-lobby-rooms', 'rooms_updated', { roomId });

    return NextResponse.json({
      ok: true,
      matchId: match.id,
      roundId: round.id,
      serverNowMs,
      showEndsAtMs,
      hideEndsAtMs,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Error iniciando partida' },
      { status: 500 }
    );
  }
}
