import { redirect } from 'next/navigation';
import { Trophy } from 'lucide-react';
import { createClient } from '@/lib/supabase/server';
import { AppHeader } from '@/components/ui/AppHeader';
import {
  LeaderboardClient,
  type GlobalRow,
  type RankedRow,
} from '@/components/leaderboard/LeaderboardClient';
import type { Profile } from '@/lib/supabase/types';

export default async function LeaderboardPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect('/');
  }

  const { data: profile } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', user.id)
    .maybeSingle();

  if (!profile?.username) {
    redirect('/auth/onboarding');
  }

  const [rankedRes, drRes, globalRes, weeklyRes, friendsRes] = await Promise.all([
    supabase.from('leaderboard_ranked').select('*').limit(100),
    supabase.from('leaderboard_diamante_rojo').select('*').limit(50),
    supabase.from('leaderboard_global').select('*').limit(100),
    supabase.from('leaderboard_weekly').select('*').limit(100),
    supabase
      .from('friendships')
      .select('friend_id')
      .eq('user_id', user.id)
      .eq('status', 'accepted'),
  ]);

  const friendIds = new Set<string>([
    user.id,
    ...(friendsRes.data ?? []).map((f) => f.friend_id as string),
  ]);

  const globalRows = (globalRes.data ?? []) as GlobalRow[];
  const friendRows = globalRows.filter((r) => friendIds.has(r.user_id));

  return (
    <div className="flex flex-1 flex-col bg-octagon-grid">
      <AppHeader profile={profile as Profile} />

      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-6 sm:py-8 safe-x safe-bottom space-y-6">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-amber-400/15 text-amber-300 border border-amber-400/35">
            <Trophy className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-2xl sm:text-3xl font-black text-white">
              Ranking Global & Ranked
            </h1>
            <p className="text-xs text-slate-400">
              Temporada 1 · De Madera IV hasta el Top 50 Diamante Rojo
            </p>
          </div>
        </div>

        <LeaderboardClient
          currentUserId={user.id}
          rankedRows={(rankedRes.data ?? []) as RankedRow[]}
          diamanteRojoRows={(drRes.data ?? []) as RankedRow[]}
          globalRows={globalRows}
          weeklyRows={(weeklyRes.data ?? []) as GlobalRow[]}
          friendRows={friendRows}
        />
      </main>
    </div>
  );
}
