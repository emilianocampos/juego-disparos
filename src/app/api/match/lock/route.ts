import { NextResponse } from 'next/server';
import { createClient as createServerSupabase } from '@/lib/supabase/server';
import { broadcastEvent, getAdminClient } from '@/lib/supabase/admin';
import { isPointInsideOctagon } from '@/game/math/raycast';

export async function POST(request: Request) {
  try {
    const supabase = await createServerSupabase();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: 'No autenticado' }, { status: 401 });

    const body = (await request.json().catch(() => null)) as {
      roundId?: string;
      x?: number;
      z?: number;
      angle?: number;
    } | null;

    if (
      !body?.roundId ||
      typeof body.x !== 'number' ||
      typeof body.z !== 'number' ||
      typeof body.angle !== 'number' ||
      !Number.isFinite(body.x) ||
      !Number.isFinite(body.z) ||
      !Number.isFinite(body.angle)
    ) {
      return NextResponse.json({ error: 'Payload inválido' }, { status: 400 });
    }

    const { roundId, x, z, angle } = body;
    const admin = getAdminClient();

    const { data: round } = await admin
      .from('rounds')
      .select('*, matches(id, room_id)')
      .eq('id', roundId)
      .single();

    if (!round || round.resolved_at) {
      return NextResponse.json(
        { error: 'La ronda ya fue resuelta o no existe' },
        { status: 409 }
      );
    }

    const matchInfo = Array.isArray(round.matches) ? round.matches[0] : round.matches;
    const roomId = matchInfo?.room_id as string;

    const { data: rp } = await admin
      .from('room_players')
      .select('is_alive')
      .eq('room_id', roomId)
      .eq('user_id', user.id)
      .maybeSingle();

    if (!rp || !rp.is_alive) {
      return NextResponse.json({ error: 'No estás vivo en esta partida' }, { status: 403 });
    }

    const activeRadius = Number(round.floor_state?.activeRadius ?? 48);
    if (!isPointInsideOctagon(x, z, activeRadius + 0.25)) {
      return NextResponse.json({ error: 'Posición fuera del piso activo' }, { status: 400 });
    }

    const spawn = round.floor_state?.spawns?.[user.id];
    if (spawn) {
      const movedDist = Math.hypot(x - spawn.x, z - spawn.z);
      // Account for Overcharge (+45% movement speed) buff + latency margin
      if (movedDist > 13.5 * 1.5 * 18) {
        return NextResponse.json(
          { error: 'Movimiento fuera de rango plausible' },
          { status: 400 }
        );
      }
    }

    const { error: lockErr } = await admin.from('locks').upsert(
      {
        round_id: roundId,
        user_id: user.id,
        x,
        z,
        angle,
        locked_at: new Date().toISOString(),
      },
      { onConflict: 'round_id,user_id' }
    );

    if (lockErr) {
      return NextResponse.json({ error: 'Error guardando disparo' }, { status: 500 });
    }

    // Broadcast ONLY userId (anti-cheat: never leak x, z, angle during HIDE)
    await broadcastEvent(`room:${roomId}`, 'player_locked', {
      roundId,
      userId: user.id,
    });

    const [{ count: aliveCount }, { count: lockCount }] = await Promise.all([
      admin
        .from('room_players')
        .select('user_id', { count: 'exact', head: true })
        .eq('room_id', roomId)
        .eq('is_alive', true),
      admin
        .from('locks')
        .select('id', { count: 'exact', head: true })
        .eq('round_id', roundId),
    ]);

    const allLocked =
      aliveCount !== null && lockCount !== null && lockCount >= aliveCount;

    return NextResponse.json({
      ok: true,
      allLocked,
      serverNowMs: Date.now(),
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Error bloqueando disparo' },
      { status: 500 }
    );
  }
}
