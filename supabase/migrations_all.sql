-- ============================================================================
-- OCTAGON LASER - 0001_core_schema.sql
-- Tablas base, triggers de onboarding y polÃ­ticas RLS estrictas
-- ============================================================================

create extension if not exists pgcrypto;

-- 1. PROFILES
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text unique check (username is null or username ~ '^[a-zA-Z0-9_]{3,20}$'),
  avatar text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. ROOMS
create table if not exists public.rooms (
  id uuid primary key default gen_random_uuid(),
  code text unique not null check (char_length(code) between 4 and 10),
  name text not null check (char_length(name) between 2 and 40),
  is_public boolean not null default true,
  is_ranked boolean not null default false,
  host_id uuid references public.profiles(id) on delete set null,
  max_players int not null default 3 check (max_players between 2 and 8),
  status text not null default 'lobby' check (status in ('lobby', 'playing', 'finished')),
  settings jsonb not null default '{"showSeconds": 4, "hideSeconds": 12, "hitboxRadius": 0.65}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 3. ROOM_PLAYERS
create table if not exists public.room_players (
  room_id uuid not null references public.rooms(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  is_ready boolean not null default false,
  is_alive boolean not null default true,
  score_in_match int not null default 0,
  joined_at timestamptz not null default now(),
  disconnected_at timestamptz,
  primary key (room_id, user_id)
);

-- 4. MATCHES
create table if not exists public.matches (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms(id) on delete cascade,
  is_ranked boolean not null default false,
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  winner_id uuid references public.profiles(id) on delete set null
);

-- 5. ROUNDS
create table if not exists public.rounds (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.matches(id) on delete cascade,
  round_number int not null check (round_number >= 1),
  seed bigint not null,
  phase text not null default 'show' check (phase in ('show', 'hide', 'reveal', 'ended')),
  phase_ends_at timestamptz,
  floor_state jsonb not null default '{}'::jsonb,
  result jsonb,
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  unique (match_id, round_number)
);

-- 6. LOCKS (Anti-trampa: no legible por rivales hasta que la ronda estÃ© resuelta)
create table if not exists public.locks (
  id uuid primary key default gen_random_uuid(),
  round_id uuid not null references public.rounds(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  x double precision not null,
  z double precision not null,
  angle double precision not null,
  locked_at timestamptz not null default now(),
  unique (round_id, user_id)
);

-- 7. PLAYER_STATS (Solo escriben Edge Functions con service_role)
create table if not exists public.player_stats (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  total_points int not null default 0,
  weekly_points int not null default 0,
  wins int not null default 0,
  kills int not null default 0,
  matches_played int not null default 0,
  current_streak int not null default 0,
  best_streak int not null default 0,
  updated_at timestamptz not null default now()
);

-- 8. FRIENDSHIPS (para pestaÃ±a Amigos en el top)
create table if not exists public.friendships (
  user_id uuid not null references public.profiles(id) on delete cascade,
  friend_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'accepted' check (status in ('pending', 'accepted')),
  created_at timestamptz not null default now(),
  primary key (user_id, friend_id),
  check (user_id <> friend_id)
);

-- ============================================================================
-- TRIGGER: crear profile y player_stats al registrarse un usuario
-- ============================================================================
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, avatar)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'avatar_url', null)
  )
  on conflict (id) do nothing;

  insert into public.player_stats (user_id)
  values (new.id)
  on conflict (user_id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Trigger genÃ©rico para updated_at
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists profiles_updated_at on public.profiles;
create trigger profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

drop trigger if exists rooms_updated_at on public.rooms;
create trigger rooms_updated_at
  before update on public.rooms
  for each row execute function public.set_updated_at();

-- ============================================================================
-- ROW LEVEL SECURITY (RLS)
-- ============================================================================
alter table public.profiles enable row level security;
alter table public.rooms enable row level security;
alter table public.room_players enable row level security;
alter table public.matches enable row level security;
alter table public.rounds enable row level security;
alter table public.locks enable row level security;
alter table public.player_stats enable row level security;
alter table public.friendships enable row level security;

-- PROFILES
create policy "profiles_select_all"
  on public.profiles for select
  using (true);

create policy "profiles_insert_own"
  on public.profiles for insert
  to authenticated
  with check (auth.uid() = id);

create policy "profiles_update_own"
  on public.profiles for update
  to authenticated
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- ROOMS
create policy "rooms_select_public_or_member"
  on public.rooms for select
  to authenticated
  using (
    is_public = true
    or host_id = auth.uid()
    or exists (
      select 1 from public.room_players rp
      where rp.room_id = rooms.id and rp.user_id = auth.uid()
    )
  );

create policy "rooms_insert_authenticated"
  on public.rooms for insert
  to authenticated
  with check (auth.uid() = host_id and is_ranked = false);

create policy "rooms_update_host"
  on public.rooms for update
  to authenticated
  using (auth.uid() = host_id and is_ranked = false)
  with check (auth.uid() = host_id and is_ranked = false);

create policy "rooms_delete_host"
  on public.rooms for delete
  to authenticated
  using (auth.uid() = host_id and is_ranked = false);

-- ROOM_PLAYERS
create policy "room_players_select_authenticated"
  on public.room_players for select
  to authenticated
  using (true);

create policy "room_players_insert_self"
  on public.room_players for insert
  to authenticated
  with check (auth.uid() = user_id);

create policy "room_players_update_self"
  on public.room_players for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "room_players_delete_self_or_host"
  on public.room_players for delete
  to authenticated
  using (
    auth.uid() = user_id
    or exists (
      select 1 from public.rooms r
      where r.id = room_players.room_id and r.host_id = auth.uid()
    )
  );

-- MATCHES (lectura autenticada; escritura solo Edge Functions / service_role)
create policy "matches_select_authenticated"
  on public.matches for select
  to authenticated
  using (true);

-- ROUNDS (lectura autenticada; escritura solo Edge Functions / service_role)
create policy "rounds_select_authenticated"
  on public.rounds for select
  to authenticated
  using (true);

-- LOCKS (RLS ESTRICTA: nadie ve los locks de otros hasta que la ronda estÃ© resuelta)
create policy "locks_select_own_or_resolved"
  on public.locks for select
  to authenticated
  using (
    user_id = auth.uid()
    or exists (
      select 1 from public.rounds r
      where r.id = locks.round_id and r.resolved_at is not null
    )
  );
-- Sin policies de INSERT/UPDATE/DELETE en locks: solo Edge Functions con service_role.

-- PLAYER_STATS (lectura pÃºblica para rankings; escritura solo Edge Functions)
create policy "player_stats_select_all"
  on public.player_stats for select
  using (true);

-- FRIENDSHIPS
create policy "friendships_select_own"
  on public.friendships for select
  to authenticated
  using (auth.uid() = user_id or auth.uid() = friend_id);

create policy "friendships_insert_own"
  on public.friendships for insert
  to authenticated
  with check (auth.uid() = user_id);

create policy "friendships_delete_own"
  on public.friendships for delete
  to authenticated
  using (auth.uid() = user_id or auth.uid() = friend_id);
-- ============================================================================
-- OCTAGON LASER - 0002_ranked_schema.sql
-- Sistema Ranked (Madera -> Diamante Rojo), temporadas, cola y configuraciÃ³n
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

-- 2. RANKED_CONFIG (fÃ³rmulas, umbrales y topes editables sin tocar cÃ³digo)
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

-- 6. RANK_HISTORY (para grÃ¡fico de evoluciÃ³n de LP en el perfil)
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
-- SEED INICIAL: Temporada 1 (8 semanas) y configuraciÃ³n Ranked
-- ============================================================================
insert into public.seasons (name, starts_at, ends_at, is_active)
values (
  'Temporada 1: GÃ©nesis NeÃ³n',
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
-- ============================================================================
-- OCTAGON LASER - 0003_views_and_indexes.sql
-- Vistas de leaderboards (Global, Semanal, Ranked, Diamante Rojo) e Ã­ndices
-- ============================================================================

-- FunciÃ³n determinista de rating absoluto (Madera 0-399 ... Obsidiana 2400+ / Diamante Rojo)
create or replace function public.compute_absolute_rating(
  p_tier text,
  p_division int,
  p_lp int
)
returns int
language sql
immutable
as $$
  select case p_tier
    when 'madera'        then 0    + (4 - coalesce(p_division, 4)) * 100 + least(greatest(p_lp, 0), 99)
    when 'bronce'        then 400  + (4 - coalesce(p_division, 4)) * 100 + least(greatest(p_lp, 0), 99)
    when 'plata'         then 800  + (4 - coalesce(p_division, 4)) * 100 + least(greatest(p_lp, 0), 99)
    when 'oro'           then 1200 + (4 - coalesce(p_division, 4)) * 100 + least(greatest(p_lp, 0), 99)
    when 'platino'       then 1600 + (4 - coalesce(p_division, 4)) * 100 + least(greatest(p_lp, 0), 99)
    when 'diamante'      then 2000 + (4 - coalesce(p_division, 4)) * 100 + least(greatest(p_lp, 0), 99)
    when 'obsidiana'     then 2400 + greatest(p_lp, 0)
    when 'diamante_rojo' then 2400 + greatest(p_lp, 0)
    else -1
  end;
$$;

-- 1. LEADERBOARD GLOBAL (Top 100 por total_points)
create or replace view public.leaderboard_global as
select
  row_number() over (order by ps.total_points desc, ps.wins desc, ps.kills desc) as rank_position,
  p.id as user_id,
  p.username,
  p.avatar,
  ps.total_points,
  ps.wins,
  ps.kills,
  ps.matches_played,
  ps.best_streak
from public.player_stats ps
join public.profiles p on p.id = ps.user_id
where p.username is not null
order by ps.total_points desc, ps.wins desc, ps.kills desc
limit 100;

-- 2. LEADERBOARD WEEKLY (Top 100 por weekly_points)
create or replace view public.leaderboard_weekly as
select
  row_number() over (order by ps.weekly_points desc, ps.wins desc, ps.kills desc) as rank_position,
  p.id as user_id,
  p.username,
  p.avatar,
  ps.weekly_points,
  ps.total_points,
  ps.wins,
  ps.kills,
  ps.matches_played
from public.player_stats ps
join public.profiles p on p.id = ps.user_id
where p.username is not null
order by ps.weekly_points desc, ps.wins desc, ps.kills desc
limit 100;

-- 3. LEADERBOARD RANKED (temporada activa, orden por rating absoluto)
create or replace view public.leaderboard_ranked as
select
  row_number() over (
    order by
      case when rp.tier = 'diamante_rojo' then 1 else 0 end desc,
      public.compute_absolute_rating(rp.tier, rp.division, rp.lp) desc,
      rp.wins desc
  ) as rank_position,
  p.id as user_id,
  p.username,
  p.avatar,
  rp.season_id,
  rp.tier,
  rp.division,
  rp.lp,
  public.compute_absolute_rating(rp.tier, rp.division, rp.lp) as absolute_rating,
  rp.wins,
  rp.losses,
  rp.peak_tier,
  rp.peak_division,
  rp.peak_lp
from public.ranked_profiles rp
join public.seasons s on s.id = rp.season_id and s.is_active = true
join public.profiles p on p.id = rp.user_id
where rp.tier <> 'unranked' and p.username is not null
order by
  case when rp.tier = 'diamante_rojo' then 1 else 0 end desc,
  public.compute_absolute_rating(rp.tier, rp.division, rp.lp) desc,
  rp.wins desc;

-- 4. LEADERBOARD DIAMANTE ROJO (Ã‰lite Top 50)
create or replace view public.leaderboard_diamante_rojo as
select
  row_number() over (order by rp.lp desc, rp.wins desc) as rank_position,
  p.id as user_id,
  p.username,
  p.avatar,
  rp.season_id,
  rp.tier,
  rp.lp,
  public.compute_absolute_rating(rp.tier, rp.division, rp.lp) as absolute_rating,
  rp.wins,
  rp.losses
from public.ranked_profiles rp
join public.seasons s on s.id = rp.season_id and s.is_active = true
join public.profiles p on p.id = rp.user_id
where rp.tier = 'diamante_rojo' and p.username is not null
order by rp.lp desc, rp.wins desc
limit 50;

-- ============================================================================
-- ÃNDICES DE RENDIMIENTO
-- ============================================================================
create index if not exists idx_rooms_public_status on public.rooms (is_public, status, created_at desc);
create index if not exists idx_rooms_code on public.rooms (code);
create index if not exists idx_room_players_user on public.room_players (user_id);
create index if not exists idx_rounds_match_number on public.rounds (match_id, round_number desc);
create index if not exists idx_locks_round on public.locks (round_id);
create index if not exists idx_player_stats_total_points on public.player_stats (total_points desc, wins desc);
create index if not exists idx_player_stats_weekly_points on public.player_stats (weekly_points desc, wins desc);
create index if not exists idx_ranked_profiles_season_tier_lp on public.ranked_profiles (season_id, tier, lp desc);
create index if not exists idx_ranked_profiles_season_rating on public.ranked_profiles (season_id, public.compute_absolute_rating(tier, division, lp) desc);
create index if not exists idx_rank_history_user_season on public.rank_history (user_id, season_id, created_at desc);
create index if not exists idx_matchmaking_queue_mmr on public.matchmaking_queue (mmr, joined_at asc);
-- ============================================================================
-- OCTAGON LASER - 0004_cron_jobs.sql
-- Funciones de mantenimiento y jobs de pg_cron:
--  1. Limpieza de salas viejas
--  2. RecÃ¡lculo horario de Top 50 Diamante Rojo (>= 300 LP en Obsidiana)
--  3. Decay de inactividad (> 14 dÃ­as sin jugar en Obsidiana / Diamante Rojo: -20 LP/dÃ­a)
--  4. Reset semanal del leaderboard_weekly
-- ============================================================================

-- 1. Limpieza de salas viejas / abandonadas
create or replace function public.cleanup_stale_rooms()
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  deleted_count int;
begin
  delete from public.rooms
  where
    (status = 'finished' and updated_at < now() - interval '2 hours')
    or (status = 'lobby' and updated_at < now() - interval '3 hours');

  get diagnostics deleted_count = row_count;
  return deleted_count;
end;
$$;

-- 2. RecÃ¡lculo horario de Top 50 Diamante Rojo
create or replace function public.recalculate_diamante_rojo()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_season_id uuid;
begin
  select id into v_season_id
  from public.seasons
  where is_active = true
  limit 1;

  if v_season_id is null then
    return;
  end if;

  -- Top 50 elegibles (Obsidiana o Diamante Rojo con al menos 300 LP)
  with eligible as (
    select user_id
    from public.ranked_profiles
    where season_id = v_season_id
      and tier in ('obsidiana', 'diamante_rojo')
      and lp >= 300
    order by lp desc, wins desc, mmr desc
    limit 50
  )
  update public.ranked_profiles rp
  set
    tier = case
      when exists (select 1 from eligible e where e.user_id = rp.user_id) then 'diamante_rojo'
      else 'obsidiana'
    end,
    division = null,
    peak_tier = case
      when exists (select 1 from eligible e where e.user_id = rp.user_id) then 'diamante_rojo'
      else rp.peak_tier
    end,
    updated_at = now()
  where rp.season_id = v_season_id
    and rp.tier in ('obsidiana', 'diamante_rojo');
end;
$$;

-- 3. Inactividad: -20 LP/dÃ­a despuÃ©s de 14 dÃ­as sin jugar en Obsidiana / Diamante Rojo (piso 0 LP)
create or replace function public.apply_ranked_inactivity_decay()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_season_id uuid;
begin
  select id into v_season_id
  from public.seasons
  where is_active = true
  limit 1;

  if v_season_id is null then
    return;
  end if;

  update public.ranked_profiles
  set
    lp = greatest(0, lp - 20),
    updated_at = now()
  where season_id = v_season_id
    and tier in ('obsidiana', 'diamante_rojo')
    and last_ranked_at is not null
    and last_ranked_at < now() - interval '14 days'
    and lp > 0;
end;
$$;

-- 4. Reset semanal de puntos
create or replace function public.reset_weekly_leaderboard()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.player_stats
  set weekly_points = 0, updated_at = now()
  where weekly_points <> 0;
end;
$$;

-- Programar jobs con pg_cron si la extensiÃ³n estÃ¡ disponible
do $$
begin
  create extension if not exists pg_cron;

  perform cron.unschedule(jobid)
  from cron.job
  where jobname in (
    'octagon_cleanup_stale_rooms',
    'octagon_recalc_diamante_rojo',
    'octagon_ranked_inactivity_decay',
    'octagon_reset_weekly_leaderboard'
  );

  perform cron.schedule(
    'octagon_cleanup_stale_rooms',
    '*/30 * * * *',
    $$select public.cleanup_stale_rooms();$$
  );

  perform cron.schedule(
    'octagon_recalc_diamante_rojo',
    '0 * * * *',
    $$select public.recalculate_diamante_rojo();$$
  );

  perform cron.schedule(
    'octagon_ranked_inactivity_decay',
    '0 4 * * *',
    $$select public.apply_ranked_inactivity_decay();$$
  );

  perform cron.schedule(
    'octagon_reset_weekly_leaderboard',
    '0 0 * * 1',
    $$select public.reset_weekly_leaderboard();$$
  );
exception
  when others then
    raise notice 'pg_cron no estÃ¡ habilitado todavÃ­a en esta instancia: %', sqlerrm;
end;
$$;
