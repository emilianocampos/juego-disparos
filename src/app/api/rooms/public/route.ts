import { NextResponse } from 'next/server';
import { createClient as createServerSupabase } from '@/lib/supabase/server';
import { broadcastEvent, getAdminClient } from '@/lib/supabase/admin';
import { GAME_CONSTANTS } from '@/game/constants';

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
    const { data, error } = await admin
      .from('rooms')
      .select('*, room_players(count)')
      .eq('is_public', true)
      .eq('is_ranked', false)
      .eq('status', 'lobby')
      .order('created_at', { ascending: false })
      .limit(25);

    if (error) {
      return NextResponse.json({ error: error.message, rooms: [] }, { status: 500 });
    }

    const rooms = (data ?? [])
      .map((r) => {
        const rp = (r as unknown as { room_players?: Array<{ count: number }> }).room_players;
        return {
          ...r,
          player_count: rp?.[0]?.count ?? 0,
        };
      })
      .filter((r) => r.player_count > 0);

    return NextResponse.json({ rooms });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Error listando salas', rooms: [] },
      { status: 500 }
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
    };

    const admin = getAdminClient();
    const code = generateRoomCode();
    const name = (body.name ?? 'Arena Pública').trim().slice(0, 40) || 'Arena Pública';
    const isPublic = body.isPublic !== false;
    const maxPlayers = Math.max(
      GAME_CONSTANTS.MIN_PLAYERS,
      Math.min(GAME_CONSTANTS.MAX_PLAYERS, Number(body.maxPlayers ?? GAME_CONSTANTS.DEFAULT_PLAYERS))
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

    const { error: joinErr } = await admin.from('room_players').insert({
      room_id: room.id,
      user_id: user.id,
      is_ready: false,
      is_alive: true,
    });

    if (joinErr) {
      return NextResponse.json({ error: joinErr.message }, { status: 500 });
    }

    if (room.is_public) {
      await broadcastEvent('public-lobby-rooms', 'rooms_updated', {
        roomId: room.id,
        code: room.code,
      });
    }

    return NextResponse.json({ ok: true, room });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Error creando sala' },
      { status: 500 }
    );
  }
}
