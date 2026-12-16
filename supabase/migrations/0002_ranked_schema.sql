-- ============================================================================
-- OCTAGON LASER - 0002_ranked_schema.sql
-- Sistema Ranked (Madera -> Diamante Rojo), temporadas, cola y configuración
-- ============================================================================

-- 1. SEASONS (temporadas de 8 semanas)
create table if not exists public.seasons (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  is_active boolean not null default false,
  created_at timestamptz not null default now(),
  check (ends_at > starts_at)
);

-- Garantizar una sola temporada activa a la vez
create unique index if not exists idx_seasons_single_active
  on public.seasons (is_active)
  where (is_active = true);

-- 2. RANKED_CONFIG (fórmulas, umbrales y topes editables sin tocar código)
create table if not exists public.ranked_config (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);

-- 3. RANKED_PROFILES (solo escriben Edge Functions con service_role)
create table if not exists public.ranked_profiles (
  user_id uuid not null references public.profiles(id) on delete cascade,
  season_id uuid not null references public.seasons(id) on delete cascade,
  mmr double precision not null default 1000,
  tier text not null default 'unranked' check (
    tier in ('unranked', 'madera', 'bronce', 'plata', 'oro', 'platino', 'diamante', 'obsidiana', 'diamante_rojo')
  ),
  division int check (division is null or division between 1 and 4),
  lp int not null default 0 check (lp >= 0),
  placement_games_left int not null default 10 check (placement_games_left >= 0),
  peak_tier text check (
    peak_tier is null or peak_tier in ('madera', 'bronce', 'plata', 'oro', 'platino', 'diamante', 'obsidiana', 'diamante_rojo')
  ),
  peak_division int check (peak_division is null or peak_division between 1 and 4),
  peak_lp int not null default 0,
  demotion_shield_games int not null default 0 check (demotion_shield_games >= 0),
  wins int not null default 0,
  losses int not null default 0,
  abandon_count int not null default 0,
  queue_ban_until timestamptz,
  last_ranked_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (user_id, season_id)
);

-- 4. RANKED_MATCH_RESULTS (desglose completo por partida)
create table if not exists public.ranked_match_results (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.matches(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  season_id uuid not null references public.seasons(id) on delete cascade,
  placement int not null check (placement >= 1),
  lp_before int not null,
  lp_after int not null,
  lp_delta int not null,
  tier_before text not null,
  division_before int,
  tier_after text not null,
  division_after int,
  mmr_before double precision not null,
  mmr_after double precision not null,
  performance jsonb not null default '{}'::jsonb,
  abandoned boolean not null default false,
  created_at timestamptz not null default now(),
  unique (match_id, user_id)
);

-- 5. MATCHMAKING_QUEUE (cola ranked; solo escribe Edge Function ranked_queue_join)
create table if not exists public.matchmaking_queue (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  mmr double precision not null,
  tier text not null,
  joined_at timestamptz not null default now(),
  search_window int not null default 100,
  updated_at timestamptz not null default now()
);

-- 6. RANK_HISTORY (para gráfico de evolución de LP en el perfil)
create table if not exists public.rank_history (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  season_id uuid not null references public.seasons(id) on delete cascade,
  tier text not null,
  division int,
  lp int not null,
  absolute_rating int not null,
  created_at timestamptz not null default now()
);

-- ============================================================================
-- SEED INICIAL: Temporada 1 (8 semanas) y configuración Ranked
-- ============================================================================
insert into public.seasons (name, starts_at, ends_at, is_active)
values (
  'Temporada 1: Génesis Neón',
  now(),
  now() + interval '56 days',
  true
)
on conflict (name) do nothing;

insert into public.ranked_config (key, value)
values
  ('lp_formula', '{"baseMin": -22, "baseSpan": 47, "perfMin": -10, "perfMax": 10, "mmrMultMin": 0.7, "mmrMultMax": 1.3, "lpCapMax": 40, "lpCapMin": -35, "abandonPenaltyLp": -10}'::jsonb),
  ('progression', '{"lpPerDivision": 100, "demotionResetLp": 75, "demotionShieldGames": 3, "placementGames": 10, "placementMaxTier": "oro", "placementMaxDivision": 2, "diamanteRojoTopN": 50, "diamanteRojoMinLp": 300, "decayInactiveDays": 14, "decayLpPerDay": 20}'::jsonb),
  ('abandon_bans_minutes', '[5, 15, 60]'::jsonb),
  ('matchmaking', '{"initialWindow": 100, "expandStep": 75, "expandEverySeconds": 10, "maxWindow": 500, "minPlayers": 3, "maxPlayers": 8}'::jsonb)
on conflict (key) do nothing;

-- ============================================================================
-- ROW LEVEL SECURITY (RLS estricta: solo Edge Functions / service_role escriben)
-- ============================================================================
alter table public.seasons enable row level security;
alter table public.ranked_config enable row level security;
alter table public.ranked_profiles enable row level security;
alter table public.ranked_match_results enable row level security;
alter table public.matchmaking_queue enable row level security;
alter table public.rank_history enable row level security;

create policy "seasons_select_all"
  on public.seasons for select
  using (true);

create policy "ranked_config_select_all"
  on public.ranked_config for select
  using (true);

create policy "ranked_profiles_select_all"
  on public.ranked_profiles for select
  using (true);

create policy "ranked_match_results_select_authenticated"
  on public.ranked_match_results for select
  to authenticated
  using (true);

create policy "matchmaking_queue_select_own"
  on public.matchmaking_queue for select
  to authenticated
  using (auth.uid() = user_id);

create policy "rank_history_select_all"
  on public.rank_history for select
  using (true);
