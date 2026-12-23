import Link from 'next/link';
import { redirect } from 'next/navigation';
import { AlertTriangle, ShoppingBag, User } from 'lucide-react';
import { createClient } from '@/lib/supabase/server';
import { AppHeader } from '@/components/ui/AppHeader';
import { AvatarBadge } from '@/components/ui/AvatarBadge';
import { RoomList } from '@/components/lobby/RoomList';
import { RankedQueueCard } from '@/components/lobby/RankedQueueCard';
import { OnlinePlayersChallenge } from '@/components/lobby/OnlinePlayersChallenge';
import { t } from '@/lib/i18n';
import type { Profile, PlayerStats, RankTier, Room } from '@/lib/supabase/types';

export const dynamic = 'force-dynamic';

export default async function LobbyPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect('/');
  }

  const { data: profileData, error: profileError } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', user.id)
    .maybeSingle();

  const dbSchemaMissing =
    profileError?.code === '42P01' || profileError?.code === 'PGRST205';

  if (!dbSchemaMissing && !profileData?.username) {
    redirect('/auth/onboarding');
  }

  const profile: Profile = (profileData as Profile | null) ?? {
    id: user.id,
    username: user.email?.split('@')[0] ?? 'Piloto',
    avatar: null,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };

  const [statsRes, roomsRes, seasonRes] = await Promise.all([
    supabase
      .from('player_stats')
      .select('*')
      .eq('user_id', user.id)
      .maybeSingle(),
    supabase
      .from('rooms')
      .select('*, room_players(user_id)')
      .eq('is_public', true)
      .eq('is_ranked', false)
      .eq('status', 'lobby')
      .order('created_at', { ascending: false })
      .limit(20),
    supabase.from('seasons').select('id').eq('is_active', true).maybeSingle(),
  ]);

  const stats = statsRes.data as PlayerStats | null;
  const roomsData = roomsRes.data;

  let rankedSummary: {
    tier: RankTier;
    division: number | null;
    lp: number;
    placementGamesLeft: number;
    wins: number;
    losses: number;
  } | null = null;

  if (seasonRes.data?.id) {
    const { data: rp } = await supabase
      .from('ranked_profiles')
      .select('tier, division, lp, placement_games_left, wins, losses')
      .eq('user_id', user.id)
      .eq('season_id', seasonRes.data.id)
      .maybeSingle();

    if (rp) {
      rankedSummary = {
        tier: rp.tier as RankTier,
        division: rp.division,
        lp: rp.lp,
        placementGamesLeft: rp.placement_games_left,
        wins: rp.wins,
        losses: rp.losses,
      };
    }
  }

  const initialRooms = (roomsData ?? [])
    .map((r) => {
      const rp = (r as unknown as { room_players?: Array<{ user_id: string }> }).room_players;
      return {
        ...(r as Room),
        player_count: Array.isArray(rp) ? rp.length : 0,
      };
    })
    .filter((r) => r.player_count > 0 && r.player_count < r.max_players);

  return (
    <div className="flex flex-1 flex-col bg-octagon-grid">
      <AppHeader profile={profile} />

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 sm:py-8 safe-x safe-bottom space-y-6">
        {dbSchemaMissing && (
          <div className="rounded-2xl border border-amber-400/40 bg-amber-500/10 p-4 flex items-start gap-3">
            <AlertTriangle className="h-5 w-5 text-amber-400 shrink-0 mt-0.5" />
            <div className="text-xs sm:text-sm text-amber-100 space-y-1">
              <p className="font-bold">Falta ejecutar las migraciones SQL en Supabase</p>
              <p className="text-amber-200/80">
                Pegá <code className="font-mono">supabase/migrations_all.sql</code> en el SQL Editor de Supabase y recargá.
              </p>
            </div>
          </div>
        )}

        <section className="rounded-2xl border border-blue-500/25 bg-[#0c1224]/85 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <AvatarBadge avatar={profile.avatar} username={profile.username} size="lg" />
            <div>
              <p className="text-xs uppercase tracking-widest text-cyan-400 font-bold">
                {t.lobby.welcome}
              </p>
              <h1 className="text-2xl font-black text-white">
                {profile.username}
              </h1>
              <p className="text-xs text-slate-400 mt-0.5">
                {stats?.total_points ?? 0} pts · {stats?.wins ?? 0} victorias · {stats?.kills ?? 0} eliminaciones
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/shop"
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-amber-400/45 bg-amber-500/15 px-4 py-2.5 text-sm font-black text-amber-200 hover:bg-amber-500/25 transition-colors"
            >
              <ShoppingBag className="h-4 w-4 text-amber-300" />
              Tienda de Skins
            </Link>
            <Link
              href={profile.username ? `/profile/${profile.username}` : '/profile'}
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-cyan-400/35 bg-cyan-400/10 px-4 py-2.5 text-sm font-bold text-cyan-200 hover:bg-cyan-400/20 transition-colors"
            >
              <User className="h-4 w-4" />
              Ver mi perfil
            </Link>
          </div>
        </section>

        <RoomList
          userId={profile.id}
          username={profile.username ?? 'Piloto'}
          initialRooms={initialRooms}
        />

        <RankedQueueCard userId={profile.id} rankedSummary={rankedSummary} />

        <OnlinePlayersChallenge
          currentUser={{
            id: profile.id,
            username: profile.username ?? 'Piloto',
            avatar: profile.avatar,
          }}
        />
      </main>
    </div>
  );
}
