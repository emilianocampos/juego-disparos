import { NextResponse } from 'next/server';
import { createClient as createServerSupabase } from '@/lib/supabase/server';
import { broadcastEvent, getAdminClient } from '@/lib/supabase/admin';
import { finalizeMatchOnServer } from '@/lib/game/finalizeMatchServer';

export async function POST(request: Request) {
  try {
    const supabase = await createServerSupabase();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: 'No autenticado' }, { status: 401 });

    const { roomId, x, z } = (await request.json().catch(() => ({}))) as {
      roomId?: string;
      x?: number;
      z?: number;
    };
    if (!roomId) return NextResponse.json({ error: 'roomId requerido' }, { status: 400 });

    const admin = getAdminClient();

    // Mark falling player eliminated
    await admin
      .from('room_players')
      .update({ is_alive: false })
      .eq('room_id', roomId)
      .eq('user_id', user.id);

    await broadcastEvent(`room:${roomId}`, 'player_fell', {
      userId: user.id,
      x: typeof x === 'number' && Number.isFinite(x) ? x : undefined,
      z: typeof z === 'number' && Number.isFinite(z) ? z : undefined,
    });

    // Check remaining alive players
    const { data: allPlayers } = await admin
      .from('room_players')
      .select('user_id, is_alive')
      .eq('room_id', roomId);

    const alive = (allPlayers ?? []).filter((p) => p.is_alive);
    const participantIds = (allPlayers ?? []).map((p) => p.user_id as string);

    if (alive.length <= 1) {
      const winnerId = alive.length === 1 ? (alive[0].user_id as string) : null;
      const isTie = alive.length === 0;

      const { data: match } = await admin
        .from('matches')
        .select('id, is_ranked, ended_at')
        .eq('room_id', roomId)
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
          roomId,
          isRanked: Boolean(match.is_ranked),
          winnerId,
          isTie,
          participantIds,
        });
        rankedResults = finalized.rankedResults;
        coinRewards = finalized.coinRewards;
      }

      await broadcastEvent(`room:${roomId}`, 'match_ended', {
        winnerId,
        isTie,
        rankedResults,
        coinRewards,
      });

      // Delete finished room immediately
      await admin.from('room_players').delete().eq('room_id', roomId);
      await admin.from('rooms').delete().eq('id', roomId);
      await admin.from('rooms').delete().eq('status', 'finished');

      return NextResponse.json({ ok: true, matchEnded: true, winnerId, isTie });
    }

    return NextResponse.json({ ok: true, matchEnded: false });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Error registrando caída' },
      { status: 500 }
    );
  }
}
