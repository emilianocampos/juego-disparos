-- ============================================================================
-- OCTAGON LASER - 0003_views_and_indexes.sql
-- Vistas de leaderboards (Global, Semanal, Ranked, Diamante Rojo) e índices
-- ============================================================================

-- Función determinista de rating absoluto (Madera 0-399 ... Obsidiana 2400+ / Diamante Rojo)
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

-- 4. LEADERBOARD DIAMANTE ROJO (Élite Top 50)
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
-- ÍNDICES DE RENDIMIENTO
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
