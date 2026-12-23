import { NextResponse } from 'next/server';
import { createClient as createServerSupabase } from '@/lib/supabase/server';
import { broadcastEvent, getAdminClient } from '@/lib/supabase/admin';
import { GAME_CONSTANTS } from '@/game/constants';

export const dynamic = 'force-dynamic';

function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

export async function GET() {
  try {
    const admin = getAdminClient();

    // Clean up stale abandoned rooms older than 40 minutes
    const staleCutoff = new Date(Date.now() - 40 * 60_000).toISOString();
    await admin
      .from('rooms')
      .delete()
      .in('status', ['lobby', 'finished'])
      .lt('created_at', staleCutoff);

    const { data, error } = await admin
      .from('rooms')
      .select('*, room_players(user_id)')
      .eq('is_public', true)
      .eq('is_ranked', false)
      .eq('status', 'lobby')
      .order('created_at', { ascending: false })
      .limit(25);

    if (error) {
      return NextResponse.json(
        { error: error.message },
        { status: 500, headers: { 'Cache-Control': 'no-store, max-age=0' } }
      );
    }

    const rooms = (data ?? [])
      .map((r) => {
        const rp = (r as unknown as { room_players?: Array<{ user_id: string }> }).room_players;
        const count = Array.isArray(rp) ? rp.length : 0;
        return {
          ...r,
          player_count: count,
        };
      })
      .filter((r) => r.player_count > 0 && r.player_count < r.max_players);

    return NextResponse.json(
      { rooms },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } }
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Error listando salas' },
      { status: 500, headers: { 'Cache-Control': 'no-store, max-age=0' } }
    );
  }
}

export async function POST(request: Request) {
  try {
    const supabase = await createServerSupabase();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: 'No autenticado' }, { status: 401 });

    const body = (await request.json().catch(() => ({}))) as {
      name?: string;
      isPublic?: boolean;
      maxPlayers?: number;
      hideSeconds?: number;
      inviteTargetUserId?: string;
      fromUsername?: string;
    };

    const admin = getAdminClient();

    // Remove creator from any previous stale lobby rooms they hosted so old empty rooms don't pile up
    const { data: oldHosted } = await admin
      .from('rooms')
      .select('id')
      .eq('host_id', user.id)
      .eq('status', 'lobby');

    if (oldHosted && oldHosted.length > 0) {
      const oldIds = oldHosted.map((r) => r.id as string);
      await admin.from('room_players').delete().in('room_id', oldIds);
      await admin.from('rooms').delete().in('id', oldIds);
    }

    const code = generateRoomCode();
    const name = (body.name ?? 'Arena Pública').trim().slice(0, 40) || 'Arena Pública';
    const isPublic = body.isPublic !== false;
    const maxPlayers = Math.max(
      GAME_CONSTANTS.MIN_PLAYERS,
      Math.min(
        GAME_CONSTANTS.MAX_PLAYERS,
        Number(body.maxPlayers ?? GAME_CONSTANTS.DEFAULT_PLAYERS)
      )
    );
    const hideSeconds = Math.max(
      6,
      Math.min(20, Number(body.hideSeconds ?? GAME_CONSTANTS.HIDE_PHASE_SECONDS))
    );

    const { data: room, error: roomErr } = await admin
      .from('rooms')
      .insert({
        code,
        name,
        is_public: isPublic,
        is_ranked: false,
        host_id: user.id,
        max_players: maxPlayers,
        status: 'lobby',
        settings: {
          showSeconds: GAME_CONSTANTS.SHOW_PHASE_SECONDS,
          hideSeconds,
          hitboxRadius: GAME_CONSTANTS.HITBOX_RADIUS,
        },
      })
      .select('id, code, name, is_public')
      .single();

    if (roomErr || !room) {
      return NextResponse.json(
        { error: roomErr?.message ?? 'No se pudo crear la sala.' },
        { status: 500 }
      );
    }

    // Host starts Ready by default so the match begins right away once guests join & mark Ready!
    const { error: joinErr } = await admin.from('room_players').insert({
      room_id: room.id,
      user_id: user.id,
      is_ready: true,
      is_alive: true,
    });

    if (joinErr) {
      return NextResponse.json({ error: joinErr.message }, { status: 500 });
    }

    if (room.is_public) {
      await broadcastEvent('public-lobby-rooms', 'rooms_updated', {
        roomId: room.id,
        code: room.code,
        name: room.name,
      });
    }

    // Reliable server-side in-app challenge notification (never drops like client channel.send!)
    if (body.inviteTargetUserId) {
      await broadcastEvent(
        `user-challenges:${body.inviteTargetUserId}`,
        'challenge_invite',
        {
          fromUserId: user.id,
          fromUsername: body.fromUsername ?? 'Piloto',
          roomCode: room.code,
          roomName: room.name,
        }
      );
    }

    return NextResponse.json({ ok: true, room });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Error creando sala' },
      { status: 500 }
    );
  }
}
