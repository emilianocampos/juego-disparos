'use client';

import type { RankTier } from '@/lib/supabase/types';
import { TIER_MAP, DIVISION_ROMAN, formatRankLabel } from '@/game/rules/rankConfig';

interface RankBadgeProps {
  tier: RankTier;
  division?: number | null;
  lp?: number;
  size?: 'sm' | 'md' | 'lg';
  showLabel?: boolean;
}

const SIZES = {
  sm: { box: 'h-9 w-9', text: 'text-[10px]' },
  md: { box: 'h-14 w-14', text: 'text-xs' },
  lg: { box: 'h-20 w-20', text: 'text-sm' },
};

/**
 * Custom visual emblem for each of the 8 Ranked tiers:
 * Madera (wood grain), Bronce, Plata, Oro, Platino (turquoise),
 * Diamante (crystal blue), Obsidiana (black + violet sheen),
 * Diamante Rojo (intense crimson + animated particles).
 */
export function RankBadge({
  tier,
  division = null,
  lp,
  size = 'md',
  showLabel = true,
}: RankBadgeProps) {
  if (tier === 'unranked') {
    return (
      <div className="inline-flex items-center gap-2.5">
        <div
          className={`${SIZES[size].box} flex items-center justify-center rounded-2xl border border-slate-600/50 bg-slate-900 text-slate-400 font-black`}
        >
          ?
        </div>
        {showLabel && (
          <div>
            <p className="text-xs font-black uppercase text-slate-300">Sin clasificar</p>
            <p className="text-[11px] text-slate-500">Jugá 10 de ubicación</p>
          </div>
        )}
      </div>
    );
  }

  const def = TIER_MAP[tier];
  const isRedDiamond = tier === 'diamante_rojo';
  const isObsidian = tier === 'obsidiana';
  const isWood = tier === 'madera';
  const divLabel = division && def.hasDivisions ? DIVISION_ROMAN[division] : null;

  return (
    <div className="inline-flex items-center gap-3">
      <div
        className={`relative ${SIZES[size].box} flex items-center justify-center shrink-0`}
        style={{ filter: `drop-shadow(0 0 12px ${def.glowColor})` }}
      >
        {/* Animated crimson particles for Diamante Rojo */}
        {isRedDiamond && (
          <>
            <span className="pointer-events-none absolute -top-1 left-1/4 h-1.5 w-1.5 rounded-full bg-rose-400 animate-ping" />
            <span className="pointer-events-none absolute -bottom-1 right-1/4 h-1.5 w-1.5 rounded-full bg-red-500 animate-pulse" />
            <span className="pointer-events-none absolute top-1/3 -right-1 h-1 w-1 rounded-full bg-amber-300 animate-ping" />
          </>
        )}

        <svg viewBox="0 0 100 100" className="h-full w-full">
          <defs>
            <linearGradient id={`grad-${tier}`} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor={def.primaryColor} />
              <stop offset="100%" stopColor={def.secondaryColor} />
            </linearGradient>
          </defs>

          {/* Outer Octagonal Shield */}
          <polygon
            points="30,6 70,6 94,30 94,70 70,94 30,94 6,70 6,30"
            fill={isObsidian ? '#0d0917' : `url(#grad-${tier})`}
            stroke={isRedDiamond ? '#ff6b81' : def.primaryColor}
            strokeWidth="4"
          />

          {/* Wood grain lines for Madera */}
          {isWood && (
            <g stroke="#3f2410" strokeWidth="2" opacity="0.55">
              <path d="M18 32 Q50 26 82 34" fill="none" />
              <path d="M14 52 Q50 58 86 50" fill="none" />
              <path d="M20 72 Q50 66 80 74" fill="none" />
            </g>
          )}

          {/* Violet crystal facets for Obsidiana */}
          {isObsidian && (
            <polygon
              points="50,16 78,42 66,80 34,80 22,42"
              fill="url(#grad-obsidiana)"
              opacity="0.72"
            />
          )}

          {/* Inner faceted gem for Platino / Diamante / Diamante Rojo */}
          {(tier === 'platino' || tier === 'diamante' || isRedDiamond) && (
            <polygon
              points="50,18 76,46 50,82 24,46"
              fill="#ffffff"
              opacity={isRedDiamond ? '0.28' : '0.22'}
            />
          )}

          {/* Division Roman numeral or Elite Crown */}
          <text
            x="50"
            y="58"
            textAnchor="middle"
            fill="#ffffff"
            fontSize={divLabel ? '28' : '24'}
            fontWeight="900"
            style={{ textShadow: '0 2px 6px rgba(0,0,0,0.8)' }}
          >
            {divLabel ?? (isRedDiamond ? '★' : '❖')}
          </text>
        </svg>
      </div>

      {showLabel && (
        <div className="leading-tight">
          <p
            className="text-xs sm:text-sm font-black uppercase tracking-wide"
            style={{ color: isRedDiamond ? '#ff4d6d' : def.primaryColor }}
          >
            {formatRankLabel(tier, division)}
          </p>
          {typeof lp === 'number' && (
            <p className="text-[11px] font-bold text-slate-300">{lp} LP</p>
          )}
        </div>
      )}
    </div>
  );
}
