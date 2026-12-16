'use client';

import { Sparkles } from 'lucide-react';
import type { RankTier } from '@/lib/supabase/types';
import { RankBadge } from '@/components/ranked/RankBadge';
import { formatRankLabel } from '@/game/rules/rankConfig';

interface TierPromotionFXProps {
  newTier: RankTier;
  newDivision: number | null;
  onClose: () => void;
}

export function TierPromotionFX({ newTier, newDivision, onClose }: TierPromotionFXProps) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-4 backdrop-blur-md">
      <div className="relative w-full max-w-sm overflow-hidden rounded-3xl border border-cyan-400/50 bg-gradient-to-b from-[#111936] to-[#070b18] p-7 text-center shadow-[0_0_70px_rgba(0,229,255,0.35)] space-y-5">
        <div className="mx-auto inline-flex items-center gap-1.5 rounded-full border border-amber-400/40 bg-amber-400/15 px-3 py-1 text-[11px] font-black uppercase tracking-widest text-amber-300">
          <Sparkles className="h-3.5 w-3.5" />
          ¡ASCENSO DE RANGO!
        </div>

        <div className="flex justify-center py-2 scale-125">
          <RankBadge tier={newTier} division={newDivision} size="lg" showLabel={false} />
        </div>

        <div>
          <h2 className="text-2xl font-black uppercase tracking-wide text-white">
            {formatRankLabel(newTier, newDivision)}
          </h2>
          <p className="mt-1 text-xs text-slate-300">
            Activaste un escudo de descenso de 3 partidas.
          </p>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="w-full rounded-xl bg-gradient-to-r from-blue-600 to-cyan-400 py-3 text-sm font-black text-slate-950 cursor-pointer"
        >
          Continuar
        </button>
      </div>
    </div>
  );
}
