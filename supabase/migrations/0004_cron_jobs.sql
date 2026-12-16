-- ============================================================================
-- OCTAGON LASER - 0004_cron_jobs.sql
-- Funciones de mantenimiento y jobs de pg_cron:
--  1. Limpieza de salas viejas
--  2. Recálculo horario de Top 50 Diamante Rojo (>= 300 LP en Obsidiana)
--  3. Decay de inactividad (> 14 días sin jugar en Obsidiana / Diamante Rojo: -20 LP/día)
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

-- 2. Recálculo horario de Top 50 Diamante Rojo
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

-- 3. Inactividad: -20 LP/día después de 14 días sin jugar en Obsidiana / Diamante Rojo (piso 0 LP)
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

-- Programar jobs con pg_cron si la extensión está disponible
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
    raise notice 'pg_cron no está habilitado todavía en esta instancia: %', sqlerrm;
end;
$$;
