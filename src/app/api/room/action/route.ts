import { NextResponse } from 'next/server';
import { createClient as createServerSupabase } from '@/lib/supabase/server';
import { broadcastEvent, getAdminClient } from '@/lib/supabase/admin';
import { finalizeMatchOnServer } from '@/lib/game/finalizeMatchServer';
import { getEquippedCosmeticsForUsers } from '@/lib/game/walletServer';

async function fetchNormalizedMembers(roomId: string) {
  const admin = getAdminClient();
  const { data } = await admin
    .from('room_players')
    .select('user_id, is_ready, is_alive, score_in_match, profile:profiles(username, avatar)')
    .eq('room_id', roomId)
    .order('joined_at', { ascending: true });

  const rows = data ?? [];
  const cosmeticsMap = await getEquippedCosmeticsForUsers(
    rows.map((r) => r.user_id as string)
  );

  return rows.map((row) => ({
    user_id: row.user_id,
    is_ready: row.is_ready,
    is_alive: row.is_alive,
    score_in_match: row.score_in_match,
    skinId: cosmeticsMap[row.user_id]?.skinId,
    hatId: cosmeticsMap[row.user_id]?.hatId,
    profile: Array.isArray(row.profile) ? row.profile[0] ?? null : row.profile,
  }));
}

export async function POST(request: Request) {
  try {
    const supabase = await createServerSupabase();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: 'No autenticado' }, { status: 401 });

    const body = (await request.json().catch(() => ({}))) as {
      roomId?: string;
      action?: 'toggle_ready' | 'leave' | 'kick' | 'settings' | 'sync' | 'invite';
      isReady?: boolean;
      targetUserId?: string;
      fromUsername?: string;
      maxPlayers?: number;
      hideSeconds?: number;
    };

    if (!body.roomId || !body.action) {
      return NextResponse.json({ error: 'Parámetros inválidos' }, { status: 400 });
    }

    const admin = getAdminClient();
    const { data: room } = await admin
      .from('rooms')
      .select('*')
      .eq('id', body.roomId)
      .maybeSingle();

    if (!room) {
      return NextResponse.json({ closed: true });
    }

    if (body.action === 'sync') {
      const members = await fetchNormalizedMembers(room.id);
      return NextResponse.json({ ok: true, room, members });
    }

    if (body.action === 'invite') {
      if (!body.targetUserId) {
        return NextResponse.json({ error: 'Jugador destino requerido' }, { status: 400 });
      }
      await broadcastEvent(`user-challenges:${body.targetUserId}`, 'challenge_invite', {
        fromUserId: user.id,
        fromUsername: body.fromUsername ?? 'Piloto',
        roomCode: room.code,
        roomName: room.name,
      });
      return NextResponse.json({ ok: true });
    }

    if (body.action === 'toggle_ready') {
      const nextReady = Boolean(body.isReady);
      await admin
        .from('room_players')
        .update({ is_ready: nextReady })
        .eq('room_id', room.id)
        .eq('user_id', user.id);

      const members = await fetchNormalizedMembers(room.id);
      await broadcastEvent(`room:${room.id}`, 'members_updated', { members });
      return NextResponse.json({ ok: true, members });
    }

    if (body.action === 'leave') {
      // Mid-match leave: treat as elimination (+ Ranked abandonment penalty if ranked)
      if (room.status === 'playing') {
        await admin
          .from('room_players')
          .update({ is_alive: false })
          .eq('room_id', room.id)
          .eq('user_id', user.id);

        const { data: allPlayers } = await admin
          .from('room_players')
          .select('user_id, is_alive')
          .eq('room_id', room.id);

        const alive = (allPlayers ?? []).filter((p) => p.is_alive);
        const participantIds = (allPlayers ?? []).map((p) => p.user_id as string);

        if (alive.length <= 1) {
          const winnerId = alive.length === 1 ? (alive[0].user_id as string) : null;
          const isTie = alive.length === 0;

          const { data: match } = await admin
            .from('matches')
            .select('id, is_ranked, ended_at')
            .eq('room_id', room.id)
            .order('started_at', { ascending: false })
            .limit(1)
            .maybeSingle();

          let rankedResults = {};
          let coinRewards = {};
          if (match && !match.ended_at) {
            await admin
              .from('matches')
              .update({ ended_at: new Date().toISOString(), winner_id: winnerId })
              .eq('id', match.id);

            const finalized = await finalizeMatchOnServer({
              matchId: match.id,
              roomId: room.id,
              isRanked: Boolean(match.is_ranked),
              winnerId,
              isTie,
              participantIds,
              abandonedUserIds: [user.id],
            });
            rankedResults = finalized.rankedResults;
            coinRewards = finalized.coinRewards;
          }

          await broadcastEvent(`room:${room.id}`, 'match_ended', {
            winnerId,
            isTie,
            rankedResults,
            coinRewards,
          });

          await admin.from('room_players').delete().eq('room_id', room.id);
          await admin.from('rooms').delete().eq('id', room.id);
          return NextResponse.json({ ok: true, closed: true });
        }

        return NextResponse.json({ ok: true });
      }

      const isHost = room.host_id === user.id;

      if ((isHost || room.is_ranked) && room.status === 'lobby') {
        // Host (or anyone cancelling a Ranked pre-match lobby) closes the room
        await broadcastEvent(`room:${room.id}`, 'room_closed', {
          reason: 'La sala fue cerrada.',
        });
        await admin.from('room_players').delete().eq('room_id', room.id);
        await admin.from('rooms').delete().eq('id', room.id);
        await broadcastEvent('public-lobby-rooms', 'rooms_updated', { roomId: room.id });
        return NextResponse.json({ ok: true, closed: true });
      }

      await admin
        .from('room_players')
        .delete()
        .eq('room_id', room.id)
        .eq('user_id', user.id);

      const members = await fetchNormalizedMembers(room.id);
      if (members.length === 0 && room.status === 'lobby') {
        await admin.from('rooms').delete().eq('id', room.id);
        await broadcastEvent('public-lobby-rooms', 'rooms_updated', { roomId: room.id });
        return NextResponse.json({ ok: true, closed: true });
      }

      await broadcastEvent(`room:${room.id}`, 'members_updated', { members });
      await broadcastEvent('public-lobby-rooms', 'rooms_updated', { roomId: room.id });
      return NextResponse.json({ ok: true, members });
    }

    if (body.action === 'kick') {
      if (room.host_id !== user.id || !body.targetUserId) {
        return NextResponse.json({ error: 'No autorizado' }, { status: 403 });
      }
      await admin
        .from('room_players')
        .delete()
        .eq('room_id', room.id)
        .eq('user_id', body.targetUserId);

      const members = await fetchNormalizedMembers(room.id);
      await broadcastEvent(`room:${room.id}`, 'members_updated', {
        members,
        kickedUserId: body.targetUserId,
      });
      return NextResponse.json({ ok: true, members });
    }

    if (body.action === 'settings') {
      if (room.host_id !== user.id || room.is_ranked) {
        return NextResponse.json({ error: 'No autorizado' }, { status: 403 });
      }
      const updates: Record<string, unknown> = {};
      if (typeof body.maxPlayers === 'number') {
        updates.max_players = Math.max(2, Math.min(8, body.maxPlayers));
      }
      if (typeof body.hideSeconds === 'number') {
        updates.settings = {
          ...room.settings,
          hideSeconds: Math.max(5, Math.min(20, body.hideSeconds)),
        };
      }

      const { data: updatedRoom } = await admin
        .from('rooms')
        .update(updates)
        .eq('id', room.id)
        .select('*')
        .single();

      if (updatedRoom) {
        await broadcastEvent(`room:${room.id}`, 'room_updated', { room: updatedRoom });
      }
      return NextResponse.json({ ok: true, room: updatedRoom });
    }

    return NextResponse.json({ error: 'Acción desconocida' }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Error en acción de sala' },
      { status: 500 }
    );
  }
}
