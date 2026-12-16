-- ============================================================================
-- OCTAGON LASER - 0001_core_schema.sql
-- Tablas base, triggers de onboarding y políticas RLS estrictas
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

-- 6. LOCKS (Anti-trampa: no legible por rivales hasta que la ronda esté resuelta)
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

-- 8. FRIENDSHIPS (para pestaña Amigos en el top)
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

-- Trigger genérico para updated_at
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

-- LOCKS (RLS ESTRICTA: nadie ve los locks de otros hasta que la ronda esté resuelta)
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

-- PLAYER_STATS (lectura pública para rankings; escritura solo Edge Functions)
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
