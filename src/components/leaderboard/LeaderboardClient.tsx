'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Crown, Flame, Globe, Calendar, Users } from 'lucide-react';
import { AvatarBadge } from '@/components/ui/AvatarBadge';
import { RankBadge } from '@/components/ranked/RankBadge';
import { RANK_TIERS } from '@/game/rules/rankConfig';
import type { RankTier } from '@/lib/supabase/types';

export interface GlobalRow {
  rank_position: number;
  user_id: string;
  username: string;
  avatar: string | null;
  total_points: number;
  weekly_points?: number;
  wins: number;
  kills: number;
  matches_played: number;
}

export interface RankedRow {
  rank_position: number;
  user_id: string;
  username: string;
  avatar: string | null;
  tier: RankTier;
  division: number | null;
  lp: number;
  absolute_rating: number;
  wins: number;
  losses: number;
}

interface LeaderboardClientProps {
  currentUserId: string;
  rankedRows: RankedRow[];
  diamanteRojoRows: RankedRow[];
  globalRows: GlobalRow[];
  weeklyRows: GlobalRow[];
  friendRows: GlobalRow[];
}

type TabId = 'ranked' | 'diamante_rojo' | 'global' | 'weekly' | 'friends';

export function LeaderboardClient({
  currentUserId,
  rankedRows,
  diamanteRojoRows,
  globalRows,
  weeklyRows,
  friendRows,
}: LeaderboardClientProps) {
  const [tab, setTab] = useState<TabId>('ranked');
  const [tierFilter, setTierFilter] = useState<string>('all');

  const filteredRanked =
    tierFilter === 'all'
      ? rankedRows
      : rankedRows.filter((r) => r.tier === tierFilter);

  const myRankedPos = rankedRows.find((r) => r.user_id === currentUserId);
  const myGlobalPos = globalRows.find((r) => r.user_id === currentUserId);

  const tabs: Array<{ id: TabId; label: string; icon: typeof Flame }> = [
    { id: 'ranked', label: 'Ranked', icon: Flame },
    { id: 'diamante_rojo', label: 'Diamante Rojo', icon: Crown },
    { id: 'global', label: 'Global', icon: Globe },
    { id: 'weekly', label: 'Semanal', icon: Calendar },
    { id: 'friends', label: 'Amigos', icon: Users },
  ];

  return (
    <div className="space-y-6">
      {/* My Position Summary Strip */}
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-2xl border border-rose-500/30 bg-[#0c1224]/85 p-4 flex items-center justify-between">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-rose-300">
              Mi posición Ranked
            </p>
            <p className="text-xl font-black text-white">
              {myRankedPos ? `#${myRankedPos.rank_position}` : 'Sin clasificar'}
            </p>
          </div>
          {myRankedPos && (
            <RankBadge
              tier={myRankedPos.tier}
              division={myRankedPos.division}
              lp={myRankedPos.lp}
              size="sm"
            />
          )}
        </div>

        <div className="rounded-2xl border border-cyan-400/25 bg-[#0c1224]/85 p-4 flex items-center justify-between">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-cyan-300">
              Mi posición Global
            </p>
            <p className="text-xl font-black text-white">
              {myGlobalPos ? `#${myGlobalPos.rank_position}` : 'Fuera del Top 100'}
            </p>
          </div>
          <p className="font-mono text-sm font-black text-cyan-200">
            {myGlobalPos?.total_points ?? 0} pts
          </p>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2">
        {tabs.map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-black transition-all cursor-pointer ${
                active
                  ? item.id === 'diamante_rojo'
                    ? 'border-rose-500 bg-rose-500/20 text-rose-200 shadow-[0_0_20px_rgba(255,30,66,0.3)]'
                    : 'border-cyan-400 bg-cyan-400/15 text-cyan-200'
                  : 'border-white/10 bg-[#0c1224] text-slate-400 hover:text-white'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {item.label}
            </button>
          );
        })}
      </div>

      {/* Tier filter on Ranked tab */}
      {tab === 'ranked' && (
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setTierFilter('all')}
            className={`rounded-lg px-2.5 py-1 text-[11px] font-bold cursor-pointer ${
              tierFilter === 'all'
                ? 'bg-blue-600 text-white'
                : 'bg-white/5 text-slate-400 hover:text-white'
            }`}
          >
            Todos los rangos
          </button>
          {RANK_TIERS.map((tier) => (
            <button
              key={tier.id}
              type="button"
              onClick={() => setTierFilter(tier.id)}
              className={`rounded-lg px-2.5 py-1 text-[11px] font-bold cursor-pointer ${
                tierFilter === tier.id
                  ? 'bg-cyan-400 text-slate-950'
                  : 'bg-white/5 text-slate-400 hover:text-white'
              }`}
            >
              {tier.label}
            </button>
          ))}
        </div>
      )}

      {/* Diamante Rojo Elite Header */}
      {tab === 'diamante_rojo' && (
        <div className="rounded-2xl border border-rose-500/45 bg-gradient-to-r from-[#220912] via-[#170b18] to-[#0c1224] p-5 flex items-center justify-between gap-4">
          <div>
            <p className="text-xs font-black uppercase tracking-widest text-rose-400">
              ÉLITE TOP 50 · RECÁLCULO HORARIO
            </p>
            <h2 className="mt-1 text-xl font-black text-white">
              Salón Diamante Rojo
            </h2>
            <p className="text-xs text-slate-300">
              Solo los 50 mejores jugadores de Obsidiana con al menos 300 LP alcanzan este rango.
            </p>
          </div>
          <RankBadge tier="diamante_rojo" size="md" showLabel={false} />
        </div>
      )}

      {/* Ranked / Diamante Rojo Table */}
      {(tab === 'ranked' || tab === 'diamante_rojo') && (
        <div className="overflow-hidden rounded-2xl border border-white/10 bg-[#0c1224]/85">
          {(tab === 'ranked' ? filteredRanked : diamanteRojoRows).length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-400">
              Todavía no hay jugadores clasificados en esta categoría. ¡Completá tus 10 partidas de ubicación!
            </div>
          ) : (
            <div className="divide-y divide-white/5">
              {(tab === 'ranked' ? filteredRanked : diamanteRojoRows).map((row) => {
                const isMe = row.user_id === currentUserId;
                const totalGames = row.wins + row.losses;
                const wr = totalGames > 0 ? Math.round((row.wins / totalGames) * 100) : 0;
                return (
                  <Link
                    key={row.user_id}
                    href={`/profile/${row.username}`}
                    className={`flex items-center justify-between gap-3 px-4 py-3 hover:bg-white/5 transition-colors ${
                      isMe ? 'bg-cyan-400/10' : ''
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="w-7 text-center font-mono text-sm font-black text-slate-400">
                        #{row.rank_position}
                      </span>
                      <AvatarBadge avatar={row.avatar} username={row.username} size="sm" />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-white">
                          {row.username}
                          {isMe && <span className="ml-1.5 text-[10px] text-cyan-300">(Vos)</span>}
                        </p>
                        <p className="text-[11px] text-slate-400">
                          {row.wins}W / {row.losses}L · WR {wr}%
                        </p>
                      </div>
                    </div>
                    <RankBadge tier={row.tier} division={row.division} lp={row.lp} size="sm" />
                  </Link>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Global / Weekly / Friends Table */}
      {(tab === 'global' || tab === 'weekly' || tab === 'friends') && (
        <div className="overflow-hidden rounded-2xl border border-white/10 bg-[#0c1224]/85">
          {(tab === 'global' ? globalRows : tab === 'weekly' ? weeklyRows : friendRows)
            .length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-400">
              {tab === 'friends'
                ? 'Todavía no agregaste amigos a tu lista.'
                : 'Aún no hay partidas registradas en el ranking.'}
            </div>
          ) : (
            <div className="divide-y divide-white/5">
              {(tab === 'global' ? globalRows : tab === 'weekly' ? weeklyRows : friendRows).map(
                (row, idx) => {
                  const isMe = row.user_id === currentUserId;
                  const pts = tab === 'weekly' ? (row.weekly_points ?? 0) : row.total_points;
                  return (
                    <Link
                      key={row.user_id}
                      href={`/profile/${row.username}`}
                      className={`flex items-center justify-between gap-3 px-4 py-3 hover:bg-white/5 transition-colors ${
                        isMe ? 'bg-cyan-400/10' : ''
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="w-7 text-center font-mono text-sm font-black text-slate-400">
                          #{row.rank_position ?? idx + 1}
                        </span>
                        <AvatarBadge avatar={row.avatar} username={row.username} size="sm" />
                        <div className="min-w-0">
                          <p className="truncate text-sm font-bold text-white">
                            {row.username}
                            {isMe && <span className="ml-1.5 text-[10px] text-cyan-300">(Vos)</span>}
                          </p>
                          <p className="text-[11px] text-slate-400">
                            {row.wins} victorias · {row.kills} eliminaciones
                          </p>
                        </div>
                      </div>
                      <span className="font-mono text-sm font-black text-cyan-300">
                        {pts} pts
                      </span>
                    </Link>
                  );
                }
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
