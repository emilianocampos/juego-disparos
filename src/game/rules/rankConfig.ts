import type { RankTier } from '@/lib/supabase/types';

export interface TierDefinition {
  id: Exclude<RankTier, 'unranked'>;
  label: string;
  hasDivisions: boolean;
  baseRating: number;
  primaryColor: string;
  secondaryColor: string;
  glowColor: string;
}

export const RANK_TIERS: TierDefinition[] = [
  {
    id: 'madera',
    label: 'Madera',
    hasDivisions: true,
    baseRating: 0,
    primaryColor: '#8B5A2B',
    secondaryColor: '#5C3A1E',
    glowColor: 'rgba(139, 90, 43, 0.45)',
  },
  {
    id: 'bronce',
    label: 'Bronce',
    hasDivisions: true,
    baseRating: 400,
    primaryColor: '#CD7F32',
    secondaryColor: '#7C4716',
    glowColor: 'rgba(205, 127, 50, 0.45)',
  },
  {
    id: 'plata',
    label: 'Plata',
    hasDivisions: true,
    baseRating: 800,
    primaryColor: '#CBD5E1',
    secondaryColor: '#64748B',
    glowColor: 'rgba(203, 213, 225, 0.45)',
  },
  {
    id: 'oro',
    label: 'Oro',
    hasDivisions: true,
    baseRating: 1200,
    primaryColor: '#FACC15',
    secondaryColor: '#B45309',
    glowColor: 'rgba(250, 204, 21, 0.5)',
  },
  {
    id: 'platino',
    label: 'Platino',
    hasDivisions: true,
    baseRating: 1600,
    primaryColor: '#2DD4BF',
    secondaryColor: '#0F766E',
    glowColor: 'rgba(45, 212, 191, 0.5)',
  },
  {
    id: 'diamante',
    label: 'Diamante',
    hasDivisions: true,
    baseRating: 2000,
    primaryColor: '#38BDF8',
    secondaryColor: '#1D4ED8',
    glowColor: 'rgba(56, 189, 248, 0.55)',
  },
  {
    id: 'obsidiana',
    label: 'Obsidiana',
    hasDivisions: false,
    baseRating: 2400,
    primaryColor: '#A855F7',
    secondaryColor: '#1E1B2E',
    glowColor: 'rgba(168, 85, 247, 0.6)',
  },
  {
    id: 'diamante_rojo',
    label: 'Diamante Rojo',
    hasDivisions: false,
    baseRating: 2400,
    primaryColor: '#FF1E42',
    secondaryColor: '#7F1D1D',
    glowColor: 'rgba(255, 30, 66, 0.75)',
  },
];

export const TIER_MAP: Record<Exclude<RankTier, 'unranked'>, TierDefinition> = Object.fromEntries(
  RANK_TIERS.map((t) => [t.id, t])
) as Record<Exclude<RankTier, 'unranked'>, TierDefinition>;

export const DIVISION_ROMAN: Record<number, string> = {
  4: 'IV',
  3: 'III',
  2: 'II',
  1: 'I',
};

/**
 * Editable configuration matching `public.ranked_config`.
 */
export const RANK_CONFIG = {
  // Base LP formula: base = BASE_MIN + BASE_SPAN * score
  BASE_MIN: -22,
  BASE_SPAN: 47, // 1st -> +25, last -> -22
  PERF_MOD_MIN: -10,
  PERF_MOD_MAX: 10,
  MMR_MULT_MIN: 0.7,
  MMR_MULT_MAX: 1.3,
  LP_CAP_MAX: 40,
  LP_CAP_MIN: -35,
  ABANDON_EXTRA_LP_PENALTY: -10,
  ABANDON_BAN_MINUTES: [5, 15, 60] as const,

  // Progression & shields
  LP_PER_DIVISION: 100,
  DEMOTION_RESET_LP: 75,
  DEMOTION_SHIELD_GAMES: 3,

  // Placements
  PLACEMENT_GAMES: 10,
  PLACEMENT_MAX_TIER: 'oro' as Exclude<RankTier, 'unranked'>,
  PLACEMENT_MAX_DIVISION: 2, // Oro II cap
  MMR_K_NORMAL: 32,
  MMR_K_PLACEMENT: 64,

  // Diamante Rojo elite rule & decay
  DIAMANTE_ROJO_TOP_N: 50,
  DIAMANTE_ROJO_MIN_LP: 300,
  INACTIVITY_DAYS: 14,
  INACTIVITY_DECAY_LP_PER_DAY: 20,

  // Season soft reset
  SEASON_DURATION_WEEKS: 8,
  SEASON_RESET_MEAN_MMR: 1000,
  SEASON_RESET_DIVISIONS_DROP: 2,
  SEASON_RESET_PLACEMENTS: 3,
} as const;

export function formatRankLabel(tier: RankTier, division: number | null): string {
  if (tier === 'unranked') return 'Sin clasificar';
  const def = TIER_MAP[tier];
  if (!def.hasDivisions || !division) return def.label;
  return `${def.label} ${DIVISION_ROMAN[division] ?? division}`;
}

export function computeAbsoluteRating(
  tier: RankTier,
  division: number | null,
  lp: number
): number {
  if (tier === 'unranked') return -1;
  const def = TIER_MAP[tier];
  if (!def.hasDivisions) {
    return def.baseRating + Math.max(0, lp);
  }
  const div = division ?? 4;
  return def.baseRating + (4 - div) * 100 + Math.min(99, Math.max(0, lp));
}
