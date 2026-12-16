'use client';

import { Shield } from 'lucide-react';
import type { RankTier } from '@/lib/supabase/types';
import { TIER_MAP, formatRankLabel } from '@/game/rules/rankConfig';

interface LpProgressBarProps {
  tier: RankTier;
  division: number | null;
  lp: number;
  lpDelta?: number;
  demotionShieldGames?: number;
  breakdown?: {
    baseLp: number;
    performanceModifier: number;
    mmrMultiplier: number;
    abandonPenalty?: number;
  };
}

export function LpProgressBar({
  tier,
  division,
  lp,
  lpDelta,
  demotionShieldGames = 0,
  breakdown,
}: LpProgressBarProps) {
  const def = tier === 'unranked' ? null : TIER_MAP[tier];
  const pct = def?.hasDivisions ? Math.min(100, Math.max(0, lp)) : Math.min(100, (lp / 300) * 100);

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="font-black uppercase tracking-wide text-white">
          {formatRankLabel(tier, division)}
        </span>
        <div className="flex items-center gap-2">
          {typeof lpDelta === 'number' && (
            <span
              className={`rounded-md px-2 py-0.5 font-mono font-black ${
                lpDelta >= 0
                  ? 'bg-emerald-500/20 text-emerald-300'
                  : 'bg-rose-500/20 text-rose-300'
              }`}
            >
              {lpDelta >= 0 ? `+${lpDelta}` : lpDelta} LP
            </span>
          )}
          <span className="font-mono font-bold text-slate-300">
            {def?.hasDivisions ? `${lp} / 100 LP` : `${lp} LP`}
          </span>
        </div>
      </div>

      {/* Progress Bar */}
      <div className="h-3 w-full overflow-hidden rounded-full bg-slate-900 border border-white/10">
        <div
          className="h-full rounded-full transition-all duration-700 ease-out"
          style={{
            width: `${pct}%`,
            background: def
              ? `linear-gradient(90deg, ${def.secondaryColor}, ${def.primaryColor})`
              : '#64748b',
          }}
        />
      </div>

      {/* Demotion Shield indicator */}
      {demotionShieldGames > 0 && (
        <div className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-400/30 bg-cyan-400/10 px-2.5 py-1 text-[11px] font-bold text-cyan-200">
          <Shield className="h-3.5 w-3.5" />
          Escudo de descenso activo ({demotionShieldGames} partidas)
        </div>
      )}

      {/* Detailed post-match breakdown */}
      {breakdown && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 text-[11px]">
          <div className="rounded-lg border border-white/10 bg-slate-950/70 p-2">
            <p className="text-slate-400">Posición</p>
            <p className="font-mono font-bold text-white">
              {breakdown.baseLp >= 0 ? `+${breakdown.baseLp.toFixed(1)}` : breakdown.baseLp.toFixed(1)}
            </p>
          </div>
          <div className="rounded-lg border border-white/10 bg-slate-950/70 p-2">
            <p className="text-slate-400">Jugabilidad</p>
            <p className="font-mono font-bold text-cyan-300">
              {breakdown.performanceModifier >= 0
                ? `+${breakdown.performanceModifier.toFixed(1)}`
                : breakdown.performanceModifier.toFixed(1)}
            </p>
          </div>
          <div className="rounded-lg border border-white/10 bg-slate-950/70 p-2">
            <p className="text-slate-400">Bonus MMR</p>
            <p className="font-mono font-bold text-amber-300">
              x{breakdown.mmrMultiplier.toFixed(2)}
            </p>
          </div>
          {breakdown.abandonPenalty ? (
            <div className="rounded-lg border border-rose-500/40 bg-rose-500/15 p-2">
              <p className="text-rose-200">Abandono</p>
              <p className="font-mono font-bold text-rose-300">{breakdown.abandonPenalty} LP</p>
            </div>
          ) : (
            <div className="rounded-lg border border-white/10 bg-slate-950/70 p-2">
              <p className="text-slate-400">Estado</p>
              <p className="font-bold text-emerald-300">Validado</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
