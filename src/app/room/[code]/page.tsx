import { notFound, redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { AppHeader } from '@/components/ui/AppHeader';
import { RoomClient, type RoomMember } from '@/components/room/RoomClient';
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

  const { data: roomData } = await supabase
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

  // Auto-join player if room is in lobby and not full
  const { data: existingMembership } = await supabase
    .from('room_players')
    .select('user_id')
    .eq('room_id', room.id)
    .eq('user_id', user.id)
    .maybeSingle();

  if (!existingMembership && room.status === 'lobby') {
    const { count } = await supabase
      .from('room_players')
      .select('user_id', { count: 'exact', head: true })
      .eq('room_id', room.id);

    if ((count ?? 0) < room.max_players) {
      await supabase.from('room_players').insert({
        room_id: room.id,
        user_id: user.id,
        is_ready: false,
        is_alive: true,
      });
    }
  }

  const { data: membersData } = await supabase
    .from('room_players')
    .select('user_id, is_ready, is_alive, score_in_match, profile:profiles(username, avatar)')
    .eq('room_id', room.id)
    .order('joined_at', { ascending: true });

  const initialMembers = (membersData ?? []).map((row) => ({
    user_id: row.user_id,
    is_ready: row.is_ready,
    is_alive: row.is_alive,
    score_in_match: row.score_in_match,
    profile: Array.isArray(row.profile) ? row.profile[0] ?? null : row.profile,
  })) as RoomMember[];

  return (
    <div className="flex flex-1 flex-col bg-octagon-grid">
      {room.status !== 'playing' && <AppHeader profile={profileData as Profile} />}
      <RoomClient
        initialRoom={room}
        initialMembers={initialMembers}
        currentUser={profileData as Profile}
      />
    </div>
  );
}
