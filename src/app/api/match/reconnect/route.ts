import { NextResponse } from 'next/server';
import { createClient as createServerSupabase } from '@/lib/supabase/server';
import { getAdminClient } from '@/lib/supabase/admin';

export async function POST(request: Request) {
  try {
    const supabase = await createServerSupabase();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: 'No autenticado' }, { status: 401 });

    const { roomId, action = 'reconnect' } = (await request.json().catch(() => ({}))) as {
      roomId?: string;
      action?: 'reconnect' | 'disconnect';
    };
    if (!roomId) return NextResponse.json({ error: 'roomId requerido' }, { status: 400 });

    const admin = getAdminClient();

    if (action === 'disconnect') {
      await admin
        .from('room_players')
        .update({ disconnected_at: new Date().toISOString() })
        .eq('room_id', roomId)
        .eq('user_id', user.id);
      return NextResponse.json({ ok: true });
    }

    const cutoffIso = new Date(Date.now() - 15_000).toISOString();
    await admin
      .from('room_players')
      .update({ is_alive: false })
      .eq('room_id', roomId)
      .eq('is_alive', true)
      .lt('disconnected_at', cutoffIso);

    await admin
      .from('room_players')
      .update({ disconnected_at: null })
      .eq('room_id', roomId)
      .eq('user_id', user.id);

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

    return NextResponse.json({
      ok: true,
      serverNowMs: Date.now(),
      match,
      latestRound,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Error reconectando' },
      { status: 500 }
    );
  }
}
