import { notFound, redirect } from 'next/navigation';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { broadcastEvent, getAdminClient } from '@/lib/supabase/admin';
import { RoomClient, type RoomMember } from '@/components/room/RoomClient';
import { getEquippedCosmeticsForUsers } from '@/lib/game/walletServer';
import type { Profile, Room } from '@/lib/supabase/types';

export default async function RoomPage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const { code } = await params;
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect(`/?next=/room/${encodeURIComponent(code)}`);
  }

  const { data: profileData } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', user.id)
    .maybeSingle();

  if (!profileData?.username) {
    redirect('/auth/onboarding');
  }

  // Use admin client server-side so players with the invite code can join private rooms too
  const admin = getAdminClient();

  const { data: roomData } = await admin
    .from('rooms')
    .select('*')
    .eq('code', code.toUpperCase())
    .maybeSingle();

  if (!roomData) {
    notFound();
  }

  const room = roomData as Room;

  if (room.status === 'finished') {
    redirect('/lobby');
  }

  // Auto-join player if room is in lobby and has space
  const { data: existingMembership } = await admin
    .from('room_players')
    .select('user_id')
    .eq('room_id', room.id)
    .eq('user_id', user.id)
    .maybeSingle();

  let roomFull = false;
  if (!existingMembership && room.status === 'lobby') {
    const { count } = await admin
      .from('room_players')
      .select('user_id', { count: 'exact', head: true })
      .eq('room_id', room.id);

    if ((count ?? 0) < room.max_players) {
      await admin.from('room_players').insert({
        room_id: room.id,
        user_id: user.id,
        is_ready: false,
        is_alive: true,
      });
    } else {
      roomFull = true;
    }
  }

  if (roomFull) {
    return (
      <div className="flex flex-1 flex-col bg-octagon-grid">
        <main className="mx-auto flex max-w-md flex-1 flex-col items-center justify-center px-4 text-center space-y-4">
          <div className="rounded-2xl border border-amber-400/40 bg-[#0c1224] p-6 space-y-3">
            <h1 className="text-xl font-black text-white">Sala llena</h1>
            <p className="text-xs text-slate-300">
              La sala <strong>{room.name}</strong> ya alcanzó el máximo de{' '}
              <strong>{room.max_players} jugadores</strong>. Pedile al host que aumente el límite de jugadores.
            </p>
            <Link
              href="/lobby"
              className="inline-flex items-center justify-center rounded-xl bg-gradient-to-r from-blue-600 to-cyan-400 px-4 py-2.5 text-xs font-black text-slate-950"
            >
              Volver al Lobby
            </Link>
          </div>
        </main>
      </div>
    );
  }

  const { data: membersData } = await admin
    .from('room_players')
    .select('user_id, is_ready, is_alive, score_in_match, profile:profiles(username, avatar)')
    .eq('room_id', room.id)
    .order('joined_at', { ascending: true });

  const memberUserIds = (membersData ?? []).map((row) => row.user_id as string);
  const cosmeticsMap = await getEquippedCosmeticsForUsers(memberUserIds);

  const initialMembers = (membersData ?? []).map((row) => ({
    user_id: row.user_id,
    is_ready: row.is_ready,
    is_alive: row.is_alive,
    score_in_match: row.score_in_match,
    skinId: cosmeticsMap[row.user_id]?.skinId,
    hatId: cosmeticsMap[row.user_id]?.hatId,
    profile: Array.isArray(row.profile) ? row.profile[0] ?? null : row.profile,
  })) as RoomMember[];

  if (!existingMembership && room.status === 'lobby') {
    await broadcastEvent(`room:${room.id}`, 'members_updated', {
      members: initialMembers,
    });
    if (room.is_public) {
      await broadcastEvent('public-lobby-rooms', 'rooms_updated', { roomId: room.id });
    }
  }

  return (
    <div className="flex flex-1 flex-col bg-octagon-grid">
      <RoomClient
        initialRoom={room}
        initialMembers={initialMembers}
        currentUser={profileData as Profile}
      />
    </div>
  );
}
