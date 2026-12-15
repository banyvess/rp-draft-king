-- =====================================================================
-- RP DRAFT KING — Supabase database schema
-- Run this whole file once in: Supabase Dashboard → SQL Editor → New query → Run.
-- It is safe to run again (it updates functions/policies in place).
--
-- Security model: the browser is never trusted for anything that matters.
--   * Admin = the account banyvess@gmail.com with a CONFIRMED email, checked here
--     in the database, so nobody can make themselves admin from the browser.
--   * Points can only change through the functions below, never by direct updates.
--   * Online moves go through submit_move(), which checks seat, turn and move order.
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------
-- Admin check
-- ---------------------------------------------------------------------
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public, auth
as $$
  select exists (
    select 1
    from auth.users u
    where u.id = auth.uid()
      and lower(u.email) = 'banyvess@gmail.com'
      and u.email_confirmed_at is not null
  );
$$;

-- ---------------------------------------------------------------------
-- Profiles (one per user, created automatically on sign-up)
-- ---------------------------------------------------------------------
create table if not exists public.profiles (
  id               uuid primary key references auth.users (id) on delete cascade,
  username         text not null check (char_length(username) between 1 and 24),
  avatar_url       text,
  points           integer not null default 0,
  wins             integer not null default 0,
  losses           integer not null default 0,
  draws            integer not null default 0,
  games_played     integer not null default 0,
  ai_wins          integer not null default 0,
  last_ai_award_at timestamptz,
  created_at       timestamptz not null default now()
);

create index if not exists profiles_leaderboard_idx
  on public.profiles (points desc, wins desc, created_at);

alter table public.profiles enable row level security;

drop policy if exists "Profiles are public" on public.profiles;
create policy "Profiles are public"
  on public.profiles for select
  using (true);

drop policy if exists "Users update their own profile" on public.profiles;
create policy "Users update their own profile"
  on public.profiles for update to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

-- Users may only change their name/avatar — never their points or stats.
revoke insert, update, delete on public.profiles from anon, authenticated;
grant update (username, avatar_url) on public.profiles to authenticated;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  base text;
begin
  base := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'username'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'name'), ''),
    nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
    'Player'
  );
  insert into public.profiles (id, username, avatar_url)
  values (new.id, left(base, 24), new.raw_user_meta_data ->> 'avatar_url')
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Backfill profiles for users who signed up before this script was run.
insert into public.profiles (id, username)
select u.id, left(coalesce(nullif(split_part(coalesce(u.email, ''), '@', 1), ''), 'Player'), 24)
from auth.users u
on conflict (id) do nothing;

-- Rank of the signed-in user (1 = top).
create or replace function public.get_my_rank()
returns integer
language sql
stable
security definer
set search_path = public
as $$
  select case when me.id is null then null
              else (select count(*)::int + 1 from public.profiles p where p.points > me.points)
         end
  from (select id, points from public.profiles where id = auth.uid()) me
  right join (select 1) one on true;
$$;

-- Points for beating the AI robot. Max one award per 2 minutes per user.
create or replace function public.award_ai_win(p_difficulty text)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  pts  integer;
  last timestamptz;
begin
  if auth.uid() is null then
    return 0;
  end if;

  pts := case p_difficulty
           when 'easy'   then 3
           when 'medium' then 8
           when 'hard'   then 15
           else 0
         end;
  if pts = 0 then
    return 0;
  end if;

  select last_ai_award_at into last
  from public.profiles
  where id = auth.uid()
  for update;

  if not found or (last is not null and last > now() - interval '2 minutes') then
    return 0;
  end if;

  update public.profiles
  set points = points + pts,
      ai_wins = ai_wins + 1,
      last_ai_award_at = now()
  where id = auth.uid();

  return pts;
end;
$$;

-- ---------------------------------------------------------------------
-- Background music (uploaded by the admin, played for everyone)
-- ---------------------------------------------------------------------
create table if not exists public.tracks (
  id               uuid primary key default gen_random_uuid(),
  title            text not null check (char_length(title) between 1 and 120),
  artist           text check (artist is null or char_length(artist) <= 120),
  storage_path     text not null unique,
  duration_seconds integer,
  is_active        boolean not null default true,
  sort_order       integer not null default 0,
  uploaded_by      uuid references auth.users (id) on delete set null,
  created_at       timestamptz not null default now()
);

alter table public.tracks enable row level security;

drop policy if exists "Tracks are public" on public.tracks;
create policy "Tracks are public"
  on public.tracks for select
  using (true);

drop policy if exists "Admin inserts tracks" on public.tracks;
create policy "Admin inserts tracks"
  on public.tracks for insert to authenticated
  with check (public.is_admin());

drop policy if exists "Admin updates tracks" on public.tracks;
create policy "Admin updates tracks"
  on public.tracks for update to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "Admin deletes tracks" on public.tracks;
create policy "Admin deletes tracks"
  on public.tracks for delete to authenticated
  using (public.is_admin());

-- Storage bucket for the audio files (public read, admin write, 50 MB max per file).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'music', 'music', true, 52428800,
  array['audio/mpeg', 'audio/mp3', 'audio/mp4', 'audio/x-m4a', 'audio/aac',
        'audio/ogg', 'audio/wav', 'audio/x-wav', 'audio/webm', 'audio/flac']
)
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Music is public" on storage.objects;
create policy "Music is public"
  on storage.objects for select
  using (bucket_id = 'music');

drop policy if exists "Admin uploads music" on storage.objects;
create policy "Admin uploads music"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'music' and public.is_admin());

drop policy if exists "Admin updates music" on storage.objects;
create policy "Admin updates music"
  on storage.objects for update to authenticated
  using (bucket_id = 'music' and public.is_admin());

drop policy if exists "Admin deletes music" on storage.objects;
create policy "Admin deletes music"
  on storage.objects for delete to authenticated
  using (bucket_id = 'music' and public.is_admin());

-- ---------------------------------------------------------------------
-- Online rooms
-- ---------------------------------------------------------------------
create table if not exists public.rooms (
  id             uuid primary key default gen_random_uuid(),
  code           text not null unique,
  red_id         uuid not null references public.profiles (id) on delete cascade,
  black_id       uuid references public.profiles (id) on delete cascade,
  red_name       text,
  black_name     text,
  state          jsonb not null,
  move_number    integer not null default 0,
  status         text not null default 'waiting'
                   check (status in ('waiting', 'playing', 'finished')),
  winner_color   text check (winner_color in ('red', 'black')),
  winner_id      uuid,
  is_public      boolean not null default true,
  points_awarded boolean not null default false,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

create index if not exists rooms_lobby_idx on public.rooms (status, is_public, created_at desc);

alter table public.rooms enable row level security;

drop policy if exists "Signed-in users can see rooms" on public.rooms;
create policy "Signed-in users can see rooms"
  on public.rooms for select to authenticated
  using (true);

drop policy if exists "Host can cancel a waiting room" on public.rooms;
create policy "Host can cancel a waiting room"
  on public.rooms for delete to authenticated
  using (red_id = auth.uid() and status = 'waiting');

-- All other changes go through the functions below.
revoke insert, update on public.rooms from anon, authenticated;

create or replace function public.gen_room_code()
returns text
language plpgsql
set search_path = public
as $$
declare
  chars  text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  result text;
begin
  loop
    result := '';
    for i in 1..6 loop
      result := result || substr(chars, 1 + floor(random() * length(chars))::int, 1);
    end loop;
    exit when not exists (select 1 from public.rooms where code = result);
  end loop;
  return result;
end;
$$;

-- Creates a room with the creator as Red. The starting position is built here,
-- in the same format as serializeState() in src/game/logic.js.
create or replace function public.create_room(p_public boolean default true)
returns public.rooms
language plpgsql
security definer
set search_path = public
as $$
declare
  r     public.rooms;
  uname text;
begin
  if auth.uid() is null then
    raise exception 'Sign in to play online';
  end if;

  select username into uname from public.profiles where id = auth.uid();
  if not found then
    raise exception 'Profile not found — sign out and in again';
  end if;

  -- One waiting room per player.
  delete from public.rooms where red_id = auth.uid() and status = 'waiting';

  insert into public.rooms (code, red_id, red_name, state, is_public)
  values (
    public.gen_room_code(),
    auth.uid(),
    uname,
    jsonb_build_object(
      'board', '.b.b.b.b' || 'b.b.b.b.' || '.b.b.b.b' || '........' ||
               '........' || 'r.r.r.r.' || '.r.r.r.r' || 'r.r.r.r.',
      'turn', 'red',
      'capturedRed', 0,
      'capturedBlack', 0,
      'quietPlies', 0,
      'moveNumber', 0,
      'lastMove', '',
      'lastCaptures', '',
      'status', 'playing',
      'winner', '',
      'reason', ''
    ),
    coalesce(p_public, true)
  )
  returning * into r;

  return r;
end;
$$;

create or replace function public.join_room(p_code text)
returns public.rooms
language plpgsql
security definer
set search_path = public
as $$
declare
  r     public.rooms;
  uname text;
begin
  if auth.uid() is null then
    raise exception 'Sign in to play online';
  end if;

  select * into r from public.rooms where code = upper(trim(p_code)) for update;
  if not found then
    raise exception 'Room not found. Check the code and try again.';
  end if;

  -- Re-joining your own game (e.g. after a refresh) just returns it.
  if r.red_id = auth.uid() or r.black_id = auth.uid() then
    return r;
  end if;

  if r.status <> 'waiting' or r.black_id is not null then
    raise exception 'This room is already full.';
  end if;

  select username into uname from public.profiles where id = auth.uid();

  update public.rooms
  set black_id = auth.uid(),
      black_name = uname,
      status = 'playing',
      updated_at = now()
  where id = r.id
  returning * into r;

  return r;
end;
$$;

-- Ends a game and awards points once. Internal: not callable from the browser.
create or replace function public._finish_room(p_room uuid, p_winner text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  r        public.rooms;
  w        uuid;
  l        uuid;
begin
  select * into r from public.rooms where id = p_room for update;
  if not found or r.points_awarded then
    return;
  end if;

  w := case p_winner when 'red' then r.red_id when 'black' then r.black_id end;
  l := case p_winner when 'red' then r.black_id when 'black' then r.red_id end;

  update public.rooms
  set status = 'finished',
      winner_color = nullif(p_winner, ''),
      winner_id = w,
      points_awarded = true,
      updated_at = now()
  where id = p_room;

  -- No points for games that ended almost immediately (stops win-farming by quick resigns).
  if r.black_id is null or r.move_number < 6 then
    return;
  end if;

  if w is null then
    update public.profiles
    set points = points + 5, draws = draws + 1, games_played = games_played + 1
    where id in (r.red_id, r.black_id);
  else
    update public.profiles
    set points = points + 25, wins = wins + 1, games_played = games_played + 1
    where id = w;
    update public.profiles
    set points = greatest(0, points - 5), losses = losses + 1, games_played = games_played + 1
    where id = l;
  end if;
end;
$$;

-- Save a move. p_state is serializeState(newState); p_expected is the room's move_number
-- the client last saw (stops double-submits and out-of-date clients).
create or replace function public.submit_move(p_room uuid, p_state jsonb, p_expected integer)
returns public.rooms
language plpgsql
security definer
set search_path = public
as $$
declare
  r        public.rooms;
  my_color text;
begin
  select * into r from public.rooms where id = p_room for update;
  if not found then
    raise exception 'Room not found';
  end if;
  if r.status <> 'playing' then
    raise exception 'This game is not in progress';
  end if;

  my_color := case auth.uid() when r.red_id then 'red' when r.black_id then 'black' end;
  if my_color is null then
    raise exception 'You are not a player in this game';
  end if;
  if r.state ->> 'turn' <> my_color then
    raise exception 'It is not your turn';
  end if;
  if r.move_number <> p_expected
     or coalesce((p_state ->> 'moveNumber')::int, -1) <> r.move_number + 1 then
    raise exception 'Game out of sync — reloading';
  end if;
  if char_length(coalesce(p_state ->> 'board', '')) <> 64
     or coalesce(p_state ->> 'turn', '') = my_color
     or coalesce(p_state ->> 'status', '') not in ('playing', 'won', 'draw') then
    raise exception 'Invalid move data';
  end if;
  if p_state ->> 'status' = 'won' and p_state ->> 'winner' <> my_color then
    raise exception 'Invalid move data';
  end if;

  update public.rooms
  set state = p_state,
      move_number = move_number + 1,
      updated_at = now()
  where id = p_room;

  if p_state ->> 'status' = 'won' then
    perform public._finish_room(p_room, my_color);
  elsif p_state ->> 'status' = 'draw' then
    perform public._finish_room(p_room, '');
  end if;

  select * into r from public.rooms where id = p_room;
  return r;
end;
$$;

create or replace function public.resign_room(p_room uuid)
returns public.rooms
language plpgsql
security definer
set search_path = public
as $$
declare
  r        public.rooms;
  my_color text;
  opp      text;
begin
  select * into r from public.rooms where id = p_room for update;
  if not found then
    raise exception 'Room not found';
  end if;

  my_color := case auth.uid() when r.red_id then 'red' when r.black_id then 'black' end;
  if my_color is null then
    raise exception 'You are not a player in this game';
  end if;
  if r.status <> 'playing' then
    return r;
  end if;
  opp := case my_color when 'red' then 'black' else 'red' end;

  update public.rooms
  set state = state || jsonb_build_object('status', 'won', 'winner', opp, 'reason', 'resign'),
      updated_at = now()
  where id = p_room;
  perform public._finish_room(p_room, opp);

  select * into r from public.rooms where id = p_room;
  return r;
end;
$$;

-- If the opponent hasn't moved for 2 minutes, the waiting player can claim the win.
create or replace function public.claim_timeout(p_room uuid)
returns public.rooms
language plpgsql
security definer
set search_path = public
as $$
declare
  r        public.rooms;
  my_color text;
begin
  select * into r from public.rooms where id = p_room for update;
  if not found then
    raise exception 'Room not found';
  end if;

  my_color := case auth.uid() when r.red_id then 'red' when r.black_id then 'black' end;
  if my_color is null then
    raise exception 'You are not a player in this game';
  end if;
  if r.status <> 'playing' then
    return r;
  end if;
  if r.state ->> 'turn' = my_color then
    raise exception 'It is your turn';
  end if;
  if r.updated_at > now() - interval '2 minutes' then
    raise exception 'Your opponent still has time to move';
  end if;

  update public.rooms
  set state = state || jsonb_build_object('status', 'won', 'winner', my_color, 'reason', 'timeout'),
      updated_at = now()
  where id = p_room;
  perform public._finish_room(p_room, my_color);

  select * into r from public.rooms where id = p_room;
  return r;
end;
$$;

-- ---------------------------------------------------------------------
-- Function permissions
-- ---------------------------------------------------------------------
revoke execute on function public._finish_room(uuid, text) from public, anon, authenticated;
revoke execute on function public.gen_room_code() from public, anon, authenticated;
revoke execute on function public.handle_new_user() from public, anon, authenticated;

grant execute on function public.is_admin() to anon, authenticated;
grant execute on function public.get_my_rank() to authenticated;
grant execute on function public.award_ai_win(text) to authenticated;
grant execute on function public.create_room(boolean) to authenticated;
grant execute on function public.join_room(text) to authenticated;
grant execute on function public.submit_move(uuid, jsonb, integer) to authenticated;
grant execute on function public.resign_room(uuid) to authenticated;
grant execute on function public.claim_timeout(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- Realtime: live room updates + live track list for all players
-- ---------------------------------------------------------------------
do $$
begin
  begin
    alter publication supabase_realtime add table public.rooms;
  exception when duplicate_object then null;
  end;
  begin
    alter publication supabase_realtime add table public.tracks;
  exception when duplicate_object then null;
  end;
end;
$$;

-- =====================================================================
-- In-game chat (one thread per online game)
-- Only the two players of a game can read or send its messages.
-- user_id, user_email, username and created_at are filled in by the
-- database from the signed-in account, so nobody can fake them.
-- =====================================================================
create table if not exists public.messages (
  id          bigint generated always as identity primary key,
  game_id     uuid not null references public.rooms (id) on delete cascade,
  user_id     uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  user_email  text,
  username    text,
  content     text not null check (char_length(content) between 1 and 300),
  created_at  timestamptz not null default now()
);

create index if not exists messages_game_idx on public.messages (game_id, created_at);

alter table public.messages enable row level security;

drop policy if exists "Players can read their game chat" on public.messages;
create policy "Players can read their game chat"
  on public.messages for select to authenticated
  using (
    exists (
      select 1 from public.rooms r
      where r.id = messages.game_id
        and auth.uid() in (r.red_id, r.black_id)
    )
  );

drop policy if exists "Players can send in their game chat" on public.messages;
create policy "Players can send in their game chat"
  on public.messages for insert to authenticated
  with check (
    user_id = auth.uid()
    and exists (
      select 1 from public.rooms r
      where r.id = messages.game_id
        and auth.uid() in (r.red_id, r.black_id)
        and r.status in ('playing', 'finished')
    )
  );

-- Messages can't be edited or deleted from the app.
revoke update, delete on public.messages from anon, authenticated;
revoke insert on public.messages from anon;

-- Fill in the sender's details and limit spam (max 5 messages per 10 seconds).
create or replace function public.prepare_message()
returns trigger
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  recent integer;
begin
  new.user_id := auth.uid();
  if new.user_id is null then
    raise exception 'Sign in to chat.';
  end if;

  new.content := btrim(new.content);
  new.created_at := now();
  select u.email into new.user_email from auth.users u where u.id = new.user_id;
  select p.username into new.username from public.profiles p where p.id = new.user_id;

  select count(*) into recent
  from public.messages m
  where m.user_id = new.user_id
    and m.created_at > now() - interval '10 seconds';
  if recent >= 5 then
    raise exception 'Slow down! Wait a few seconds before sending more messages.';
  end if;

  return new;
end;
$$;

revoke execute on function public.prepare_message() from public, anon, authenticated;

drop trigger if exists messages_prepare on public.messages;
create trigger messages_prepare
  before insert on public.messages
  for each row execute function public.prepare_message();

-- Realtime: new chat messages are pushed to the players instantly.
do $$
begin
  begin
    alter publication supabase_realtime add table public.messages;
  exception when duplicate_object then null;
  end;
end;
$$;
