import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { ArrowLeft, Award, Flame, Skull, Swords, Trophy } from 'lucide-react';
import { createClient } from '@/lib/supabase/server';
import { AppHeader } from '@/components/ui/AppHeader';
import { AvatarBadge } from '@/components/ui/AvatarBadge';
import { ProfileEditor } from '@/components/profile/ProfileEditor';
import { RankBadge } from '@/components/ranked/RankBadge';
import { LpProgressBar } from '@/components/ranked/LpProgressBar';
import { LpHistoryChart } from '@/components/ranked/LpHistoryChart';
import { formatRankLabel } from '@/game/rules/rankConfig';
import { t } from '@/lib/i18n';
import type { PlayerStats, Profile, RankedProfile } from '@/lib/supabase/types';

export default async function ProfileDetailPage({
  params,
}: {
  params: Promise<{ username: string }>;
}) {
  const { username } = await params;
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect('/');
  }

  const { data: viewerProfile } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', user.id)
    .maybeSingle();

  if (!viewerProfile?.username) {
    redirect('/auth/onboarding');
  }

  const { data: targetProfile } = await supabase
    .from('profiles')
    .select('*')
    .eq('username', decodeURIComponent(username))
    .maybeSingle();

  if (!targetProfile) {
    notFound();
  }

  const profile = targetProfile as Profile;
  const isOwnProfile = profile.id === user.id;

  const { data: statsData } = await supabase
    .from('player_stats')
    .select('*')
    .eq('user_id', profile.id)
    .maybeSingle();

  const stats = (statsData as PlayerStats | null) ?? {
    user_id: profile.id,
    total_points: 0,
    weekly_points: 0,
    wins: 0,
    kills: 0,
    matches_played: 0,
    current_streak: 0,
    best_streak: 0,
    updated_at: profile.created_at,
  };

  const { data: activeSeason } = await supabase
    .from('seasons')
    .select('id, name')
    .eq('is_active', true)
    .maybeSingle();

  let ranked: RankedProfile | null = null;
  let history: Array<{ absolute_rating: number; lp: number; tier: string; created_at: string }> = [];

  if (activeSeason) {
    const [rankedRes, historyRes] = await Promise.all([
      supabase
        .from('ranked_profiles')
        .select('*')
        .eq('user_id', profile.id)
        .eq('season_id', activeSeason.id)
        .maybeSingle(),
      supabase
        .from('rank_history')
        .select('absolute_rating, lp, tier, created_at')
        .eq('user_id', profile.id)
        .eq('season_id', activeSeason.id)
        .order('created_at', { ascending: false })
        .limit(20),
    ]);
    ranked = rankedRes.data as RankedProfile | null;
    history = (historyRes.data ?? []) as typeof history;
  }

  const rankedGames = (ranked?.wins ?? 0) + (ranked?.losses ?? 0);
  const winrate = rankedGames > 0 ? Math.round(((ranked?.wins ?? 0) / rankedGames) * 100) : 0;

  const statCards = [
    { label: t.profile.points, value: stats.total_points, icon: Award, color: 'text-cyan-300' },
    { label: t.profile.wins, value: stats.wins, icon: Trophy, color: 'text-amber-300' },
    { label: t.profile.kills, value: stats.kills, icon: Skull, color: 'text-rose-300' },
    { label: t.profile.matches, value: stats.matches_played, icon: Swords, color: 'text-blue-300' },
    { label: t.profile.bestStreak, value: stats.best_streak, icon: Flame, color: 'text-orange-300' },
  ];

  return (
    <div className="flex flex-1 flex-col bg-octagon-grid">
      <AppHeader profile={viewerProfile as Profile} />

      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-6 sm:py-8 safe-x safe-bottom space-y-6">
        <Link
          href="/lobby"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-400 hover:text-cyan-300 transition-colors"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          {t.common.back}
        </Link>

        {/* Identity + Current Rank Badge */}
        <section className="rounded-2xl border border-blue-500/25 bg-[#0c1224]/85 p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
          <div className="flex items-center gap-4">
            <AvatarBadge avatar={profile.avatar} username={profile.username} size="lg" />
            <div>
              <h1 className="text-2xl sm:text-3xl font-black text-white">
                {profile.username}
              </h1>
              <p className="text-xs text-slate-400 mt-0.5">
                En la arena desde {new Date(profile.created_at).toLocaleDateString('es-AR')}
              </p>
            </div>
          </div>

          <RankBadge
            tier={ranked?.tier ?? 'unranked'}
            division={ranked?.division ?? null}
            lp={ranked?.lp}
            size="md"
          />
        </section>

        {/* Ranked Season Detail + LP Bar + History Chart */}
        <section className="rounded-2xl border border-white/10 bg-[#0c1224]/80 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-cyan-300">
                {activeSeason?.name ?? t.profile.rankedStats}
              </p>
              <p className="text-xs text-slate-400">
                Winrate: <strong className="text-white">{winrate}%</strong> ({ranked?.wins ?? 0}W /{' '}
                {ranked?.losses ?? 0}L)
                {ranked?.peak_tier && (
                  <>
                    {' · '}Pico:{' '}
                    <strong className="text-amber-300">
                      {formatRankLabel(ranked.peak_tier, ranked.peak_division)} ({ranked.peak_lp} LP)
                    </strong>
                  </>
                )}
              </p>
            </div>
            {(!ranked || ranked.tier === 'unranked') && (
              <span className="rounded-lg border border-amber-400/30 bg-amber-500/10 px-2.5 py-1 text-[11px] font-bold text-amber-200">
                {t.profile.placementsLeft}: {ranked?.placement_games_left ?? 10}
              </span>
            )}
          </div>

          {ranked && ranked.tier !== 'unranked' && (
            <LpProgressBar
              tier={ranked.tier}
              division={ranked.division}
              lp={ranked.lp}
              demotionShieldGames={ranked.demotion_shield_games}
            />
          )}

          <LpHistoryChart history={history} />
        </section>

        {/* General Stats */}
        <section className="space-y-3">
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400">
            {t.profile.casualStats}
          </h2>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            {statCards.map((card) => {
              const Icon = card.icon;
              return (
                <div
                  key={card.label}
                  className="rounded-2xl border border-white/10 bg-[#0c1224]/75 p-4"
                >
                  <Icon className={`h-4 w-4 ${card.color} mb-2`} />
                  <p className="text-2xl font-black text-white">{card.value}</p>
                  <p className="text-[11px] text-slate-400 mt-0.5">{card.label}</p>
                </div>
              );
            })}
          </div>
        </section>

        {isOwnProfile && (
          <ProfileEditor userId={profile.id} currentAvatar={profile.avatar} />
        )}
      </main>
    </div>
  );
}
