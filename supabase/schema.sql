-- Overnight League schema. Run once in the Supabase SQL editor, then run seed.sql.
-- Safe to re-run on an empty project; it is NOT a migration for a live database.
-- It is the full install: every file in supabase/migrations/ up to 20261225_push.sql is already included below.

create extension if not exists pgcrypto with schema extensions;

-- ---------- tables ----------
create table seasons (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  status text not null default 'upcoming' check (status in ('upcoming','live','finished')),
  created_at timestamptz not null default now()
);

create table players (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  pin_hash text,                       -- bcrypt via pgcrypto. NEVER selectable by the browser (see grants below).
  is_admin boolean not null default false,
  failed_attempts int not null default 0,
  locked_until timestamptz
);

create table entries (                 -- a player's place in a season
  id uuid primary key default gen_random_uuid(),
  season_id uuid not null references seasons on delete cascade,
  player_id uuid not null references players on delete cascade,
  clubs text[] not null default '{}',   -- the admin decides how many clubs each player has
  unique (season_id, player_id)
);

create table matches (
  id uuid primary key default gen_random_uuid(),
  season_id uuid not null references seasons on delete cascade,
  match_no int not null,
  slot int not null,
  round int not null,
  cycle int not null,
  home_entry_id uuid not null references entries on delete cascade,
  away_entry_id uuid not null references entries on delete cascade,
  home_goals int,
  away_goals int,
  home_club text,
  away_club text,
  status text not null default 'scheduled' check (status in ('scheduled','final')),
  approved_at timestamptz,
  unique (season_id, match_no),
  check (home_entry_id <> away_entry_id)
);

create table slots (                   -- started_at locks predictions for that slot
  season_id uuid not null references seasons on delete cascade,
  slot_no int not null,
  started_at timestamptz,
  primary key (season_id, slot_no)
);

create table submissions (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references matches on delete cascade,
  home_goals int not null check (home_goals between 0 and 30),
  away_goals int not null check (away_goals between 0 and 30),
  home_club text,
  away_club text,
  submitted_by uuid not null references players,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz
);
-- At most one pending submission per match: a new one replaces the old one.
create unique index submissions_one_pending on submissions (match_id) where status = 'pending';

create table predictions (             -- Phase 2
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references matches on delete cascade,
  player_id uuid not null references players on delete cascade,
  home_goals int not null check (home_goals between 0 and 30),
  away_goals int not null check (away_goals between 0 and 30),
  points int,
  created_at timestamptz not null default now(),
  unique (match_id, player_id)
);

create table app_config (key text primary key, value text not null);
-- Can a player predict a match they play in? One line to change: update app_config set value='false' where key='predict_own_match';
insert into app_config values ('predict_own_match', 'true');

-- ---------- access: read-only for the browser, writes only through the functions below ----------
alter table seasons enable row level security;
alter table players enable row level security;
alter table entries enable row level security;
alter table matches enable row level security;
alter table slots enable row level security;
alter table submissions enable row level security;
alter table predictions enable row level security;
alter table app_config enable row level security;

create policy read_all on seasons for select using (true);
create policy read_all on players for select using (true);
create policy read_all on entries for select using (true);
create policy read_all on matches for select using (true);
create policy read_all on slots for select using (true);
create policy read_all on submissions for select using (true);
create policy read_all on app_config for select using (true);

revoke all on all tables in schema public from anon, authenticated;
grant select on seasons, entries, matches, slots, submissions, predictions, app_config to anon, authenticated;
-- players: only these columns. pin_hash, failed_attempts and locked_until are not readable.
grant select (id, name, is_admin) on players to anon, authenticated;

-- ---------- internal helpers (not callable from the browser) ----------
create or replace function _fail(msg text) returns jsonb language sql immutable set search_path = '' as
$$ select jsonb_build_object('ok', false, 'error', msg) $$;

-- Returns NULL when the PIN is right, otherwise an error message.
-- Why it returns text instead of raising: a raised error rolls back the failed-attempt counter,
-- which would make the rate limit useless.
create or replace function _check_pin(p_player uuid, p_pin text) returns text
language plpgsql security definer set search_path = public, extensions as $$
declare pl players%rowtype;
begin
  select * into pl from players where id = p_player for update;
  if not found then return 'Unknown player'; end if;
  if pl.locked_until is not null and pl.locked_until > now() then
    return 'Too many wrong PINs. Try again in ' || ceil(extract(epoch from (pl.locked_until - now())) / 60)::int || ' min.';
  end if;
  if pl.locked_until is not null then   -- lock expired: start counting again
    update players set failed_attempts = 0, locked_until = null where id = p_player;
    pl.failed_attempts := 0;
  end if;
  if pl.pin_hash is null then return 'No PIN set yet. Ask the admin to set one.'; end if;
  if p_pin is null or pl.pin_hash <> crypt(p_pin, pl.pin_hash) then
    update players set
      failed_attempts = pl.failed_attempts + 1,
      locked_until = case when pl.failed_attempts + 1 >= 5 then now() + interval '15 minutes' else null end
    where id = p_player;
    return 'Wrong PIN';
  end if;
  update players set failed_attempts = 0, locked_until = null where id = p_player;
  return null;
end $$;

-- There is one admin row. Returns NULL when the admin PIN is right.
create or replace function _check_admin(p_pin text) returns text
language plpgsql security definer set search_path = public, extensions as $$
declare aid uuid;
begin
  select id into aid from players where is_admin order by name limit 1;
  if aid is null then return 'No admin set up'; end if;
  return _check_pin(aid, p_pin);
end $$;

create or replace function _finalize(p_match uuid, hg int, ag int, hc text, ac text) returns void
language plpgsql security definer set search_path = public as $$
begin
  update matches set home_goals = hg, away_goals = ag, home_club = hc, away_club = ac,
         status = 'final', approved_at = now() where id = p_match;
  -- score predictions for this match (Phase 2): 3 exact, 1 right result, else 0
  update predictions set points = case
      when home_goals = hg and away_goals = ag then 3
      when sign(home_goals - away_goals) = sign(hg - ag) then 1
      else 0 end
  where match_id = p_match;
end $$;

revoke execute on function _fail, _check_pin, _check_admin, _finalize from public, anon, authenticated;

-- ---------- RPC: player ----------
create or replace function submit_score(p_match uuid, p_player uuid, p_pin text, p_hg int, p_ag int, p_home_club text, p_away_club text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare err text; m matches%rowtype; he entries%rowtype; ae entries%rowtype;
begin
  err := _check_pin(p_player, p_pin);
  if err is not null then return _fail(err); end if;
  select * into m from matches where id = p_match;
  if not found then return _fail('Match not found'); end if;
  if m.status = 'final' then return _fail('This match already has an approved result. Ask the admin to correct it.'); end if;
  select * into he from entries where id = m.home_entry_id;
  select * into ae from entries where id = m.away_entry_id;
  if p_player not in (he.player_id, ae.player_id) then return _fail('You can only submit a score for a match you play in.'); end if;
  if p_hg is null or p_ag is null or p_hg < 0 or p_ag < 0 or p_hg > 30 or p_ag > 30 then return _fail('Enter a score between 0 and 30.'); end if;
  if p_home_club is not null and cardinality(he.clubs) > 0 and not (p_home_club = any(he.clubs)) then return _fail('Home club is not one of that player''s clubs.'); end if;
  if p_away_club is not null and cardinality(ae.clubs) > 0 and not (p_away_club = any(ae.clubs)) then return _fail('Away club is not one of that player''s clubs.'); end if;

  delete from submissions where match_id = p_match and status = 'pending';   -- the new one replaces the old
  insert into submissions (match_id, home_goals, away_goals, home_club, away_club, submitted_by)
  values (p_match, p_hg, p_ag, p_home_club, p_away_club, p_player);
  return jsonb_build_object('ok', true);
end $$;

create or replace function submit_prediction(p_match uuid, p_player uuid, p_pin text, p_hg int, p_ag int)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare err text; m matches%rowtype; started timestamptz; own boolean;
begin
  err := _check_pin(p_player, p_pin);
  if err is not null then return _fail(err); end if;
  select * into m from matches where id = p_match;
  if not found then return _fail('Match not found'); end if;
  if m.status = 'final' then return _fail('Match already played.'); end if;
  select started_at into started from slots where season_id = m.season_id and slot_no = m.slot;
  if started is not null then return _fail('Predictions for this slot are locked.'); end if;
  if p_hg is null or p_ag is null or p_hg < 0 or p_ag < 0 or p_hg > 30 or p_ag > 30 then return _fail('Enter a score between 0 and 30.'); end if;
  select exists (select 1 from entries e where e.id in (m.home_entry_id, m.away_entry_id) and e.player_id = p_player) into own;
  if own and (select value from app_config where key = 'predict_own_match') <> 'true' then
    return _fail('You cannot predict your own match.');
  end if;
  insert into predictions (match_id, player_id, home_goals, away_goals) values (p_match, p_player, p_hg, p_ag)
  on conflict (match_id, player_id) do update set home_goals = excluded.home_goals, away_goals = excluded.away_goals;
  return jsonb_build_object('ok', true);
end $$;

-- ---------- RPC: admin ----------
create or replace function verify_admin(p_pin text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare err text;
begin
  err := _check_admin(p_pin);
  if err is not null then return _fail(err); end if;
  return jsonb_build_object('ok', true);
end $$;

create or replace function approve_submission(p_sub uuid, p_admin_pin text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare err text; s submissions%rowtype;
begin
  err := _check_admin(p_admin_pin);
  if err is not null then return _fail(err); end if;
  select * into s from submissions where id = p_sub and status = 'pending';
  if not found then return _fail('That submission is no longer pending.'); end if;
  perform _finalize(s.match_id, s.home_goals, s.away_goals, s.home_club, s.away_club);
  update submissions set status = 'approved', reviewed_at = now() where id = p_sub;
  return jsonb_build_object('ok', true);
end $$;

create or replace function edit_and_approve(p_sub uuid, p_admin_pin text, p_hg int, p_ag int, p_home_club text, p_away_club text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare err text; s submissions%rowtype;
begin
  err := _check_admin(p_admin_pin);
  if err is not null then return _fail(err); end if;
  if p_hg is null or p_ag is null or p_hg < 0 or p_ag < 0 or p_hg > 30 or p_ag > 30 then return _fail('Enter a score between 0 and 30.'); end if;
  select * into s from submissions where id = p_sub and status = 'pending';
  if not found then return _fail('That submission is no longer pending.'); end if;
  perform _finalize(s.match_id, p_hg, p_ag, p_home_club, p_away_club);
  update submissions set status = 'approved', reviewed_at = now(), home_goals = p_hg, away_goals = p_ag,
         home_club = p_home_club, away_club = p_away_club where id = p_sub;
  return jsonb_build_object('ok', true);
end $$;

create or replace function reject_submission(p_sub uuid, p_admin_pin text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare err text;
begin
  err := _check_admin(p_admin_pin);
  if err is not null then return _fail(err); end if;
  update submissions set status = 'rejected', reviewed_at = now() where id = p_sub and status = 'pending';
  return jsonb_build_object('ok', true);
end $$;

-- Admin enters or corrects a result directly (forfeit = 0-3 loss for the player who missed the slot).
create or replace function admin_set_result(p_match uuid, p_admin_pin text, p_hg int, p_ag int, p_home_club text, p_away_club text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare err text;
begin
  err := _check_admin(p_admin_pin);
  if err is not null then return _fail(err); end if;
  if p_hg is null or p_ag is null or p_hg < 0 or p_ag < 0 or p_hg > 30 or p_ag > 30 then return _fail('Enter a score between 0 and 30.'); end if;
  if not exists (select 1 from matches where id = p_match) then return _fail('Match not found'); end if;
  perform _finalize(p_match, p_hg, p_ag, p_home_club, p_away_club);
  update submissions set status = 'rejected', reviewed_at = now() where match_id = p_match and status = 'pending';
  return jsonb_build_object('ok', true);
end $$;

-- Undo a result (puts the match back to scheduled).
create or replace function clear_result(p_match uuid, p_admin_pin text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare err text;
begin
  err := _check_admin(p_admin_pin);
  if err is not null then return _fail(err); end if;
  update matches set home_goals = null, away_goals = null, home_club = null, away_club = null,
         status = 'scheduled', approved_at = null where id = p_match;
  update predictions set points = null where match_id = p_match;
  return jsonb_build_object('ok', true);
end $$;

create or replace function reset_pin(p_player uuid, p_new_pin text, p_admin_pin text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare err text;
begin
  err := _check_admin(p_admin_pin);
  if err is not null then return _fail(err); end if;
  if p_new_pin is null or p_new_pin !~ '^[0-9]{4,6}$' then return _fail('A PIN is 4 to 6 digits.'); end if;
  update players set pin_hash = crypt(p_new_pin, gen_salt('bf')), failed_attempts = 0, locked_until = null where id = p_player;
  if not found then return _fail('Unknown player'); end if;
  return jsonb_build_object('ok', true);
end $$;

create or replace function rename_player(p_player uuid, p_name text, p_admin_pin text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare err text;
begin
  err := _check_admin(p_admin_pin);
  if err is not null then return _fail(err); end if;
  if p_name is null or length(trim(p_name)) = 0 or length(p_name) > 30 then return _fail('Name must be 1 to 30 characters.'); end if;
  update players set name = trim(p_name) where id = p_player;
  return jsonb_build_object('ok', true);
end $$;

create or replace function set_clubs(p_entry uuid, p_clubs text[], p_admin_pin text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare err text; cleaned text[];
begin
  err := _check_admin(p_admin_pin);
  if err is not null then return _fail(err); end if;
  select coalesce(array_agg(distinct c), '{}') into cleaned
    from (select trim(x) as c from unnest(coalesce(p_clubs, '{}')) x) t where c <> '';
  if cardinality(cleaned) > 10 then return _fail('At most 10 clubs per player.'); end if;
  update entries set clubs = cleaned where id = p_entry;
  return jsonb_build_object('ok', true);
end $$;

-- Mark a slot as started (locks its predictions) or undo it.
create or replace function set_slot_started(p_season uuid, p_slot int, p_started boolean, p_admin_pin text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare err text;
begin
  err := _check_admin(p_admin_pin);
  if err is not null then return _fail(err); end if;
  update slots set started_at = case when p_started then coalesce(started_at, now()) else null end
   where season_id = p_season and slot_no = p_slot;
  return jsonb_build_object('ok', true);
end $$;

-- Functions the browser may call (the helpers above stay private).
grant execute on function submit_score, submit_prediction, verify_admin, approve_submission, edit_and_approve,
  reject_submission, admin_set_result, clear_result, reset_pin, rename_player, set_clubs(uuid, text[], text), set_slot_started
  to anon, authenticated;

-- Live updates for the big screen.
alter publication supabase_realtime add table matches, submissions, slots;
-- ---------- Phase 2: predictions stay hidden until the slot starts ----------
-- Everyone can read a prediction only once its slot has started or the match is final,
-- so nobody can copy someone else's pick. Players read their own through my_predictions().
drop policy if exists read_all on predictions;
create policy read_locked on predictions for select using (
  exists (
    select 1 from matches m
    left join slots s on s.season_id = m.season_id and s.slot_no = m.slot
    where m.id = predictions.match_id and (m.status = 'final' or s.started_at is not null)
  )
);

create or replace function my_predictions(p_player uuid, p_pin text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare err text;
begin
  err := _check_pin(p_player, p_pin);
  if err is not null then return _fail(err); end if;
  return jsonb_build_object('ok', true, 'predictions', coalesce(
    (select jsonb_agg(jsonb_build_object('matchId', match_id, 'hg', home_goals, 'ag', away_goals)) from predictions where player_id = p_player),
    '[]'::jsonb));
end $$;

-- ---------- Phase 3: seasons ----------
create or replace function add_player(p_name text, p_admin_pin text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare err text; pid uuid;
begin
  err := _check_admin(p_admin_pin);
  if err is not null then return _fail(err); end if;
  if p_name is null or length(trim(p_name)) = 0 or length(p_name) > 30 then return _fail('Name must be 1 to 30 characters.'); end if;
  insert into players (name) values (trim(p_name)) returning id into pid;
  return jsonb_build_object('ok', true, 'id', pid);
end $$;

create or replace function finish_season(p_season uuid, p_admin_pin text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare err text;
begin
  err := _check_admin(p_admin_pin);
  if err is not null then return _fail(err); end if;
  update seasons set status = 'finished' where id = p_season;
  if not found then return _fail('Season not found'); end if;
  return jsonb_build_object('ok', true);
end $$;

-- Starts a new live season. The fixtures come from the generator in src/lib/fixtures.js (keys: match_no, slot,
-- round, cycle, home, away; home/away are 1-based positions in p_player_ids). Any live season is archived first.
-- Each player's clubs are carried over from their latest previous entry; the admin can edit them after.
create or replace function create_season(p_name text, p_player_ids uuid[], p_fixtures jsonb, p_admin_pin text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare err text; n int; sid uuid; bad int;
begin
  err := _check_admin(p_admin_pin);
  if err is not null then return _fail(err); end if;
  if p_name is null or length(trim(p_name)) = 0 or length(p_name) > 40 then return _fail('Season name must be 1 to 40 characters.'); end if;
  n := coalesce(cardinality(p_player_ids), 0);
  if n < 2 or n % 2 <> 0 then return _fail('A season needs an even number of players.'); end if;
  if (select count(distinct id) from players where id = any(p_player_ids) and not is_admin) <> n then
    return _fail('Pick distinct players from the player list.');
  end if;
  if p_fixtures is null or jsonb_typeof(p_fixtures) <> 'array' or jsonb_array_length(p_fixtures) <> n * (n - 1) then
    return _fail('Fixtures must be a full home-and-away schedule.');
  end if;
  select count(*) into bad from jsonb_to_recordset(p_fixtures) as f(match_no int, slot int, round int, cycle int, home int, away int)
   where f.home is null or f.away is null or f.home = f.away or f.home not between 1 and n or f.away not between 1 and n
      or f.match_no is null or f.slot is null or f.round is null or f.cycle is null;
  if bad > 0 then return _fail('Fixtures are invalid.'); end if;

  update seasons set status = 'finished' where status = 'live';
  insert into seasons (name, status) values (trim(p_name), 'live') returning id into sid;

  insert into entries (season_id, player_id, clubs)
  select sid, u.pid, coalesce((
      select e.clubs from entries e join seasons s on s.id = e.season_id
      where e.player_id = u.pid and e.season_id <> sid order by s.created_at desc limit 1), '{}')
  from unnest(p_player_ids) as u(pid);

  insert into slots (season_id, slot_no)
  select sid, g from generate_series(1, (select max(slot) from jsonb_to_recordset(p_fixtures) as f(slot int))) g;

  insert into matches (season_id, match_no, slot, round, cycle, home_entry_id, away_entry_id)
  select sid, f.match_no, f.slot, f.round, f.cycle, he.id, ae.id
  from jsonb_to_recordset(p_fixtures) as f(match_no int, slot int, round int, cycle int, home int, away int)
  join (select pid, idx from unnest(p_player_ids) with ordinality as u(pid, idx)) hp on hp.idx = f.home
  join (select pid, idx from unnest(p_player_ids) with ordinality as u(pid, idx)) ap on ap.idx = f.away
  join entries he on he.season_id = sid and he.player_id = hp.pid
  join entries ae on ae.season_id = sid and ae.player_id = ap.pid;

  return jsonb_build_object('ok', true, 'id', sid);
end $$;

grant execute on function my_predictions(uuid, text), add_player(text, text), finish_season(uuid, text),
  create_season(text, uuid[], jsonb, text) to anon, authenticated;

alter publication supabase_realtime add table predictions;

-- ---------- Extend a season: more slots and matches ----------
-- Add one custom slot. p_matches = [{"home": <player id>, "away": <player id>}, ...] (1 to 10 matches).
-- Each player may appear once per slot (one console, one match at a time).
create or replace function add_slot(p_season uuid, p_matches jsonb, p_admin_pin text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare err text; cnt int; bad int; new_slot int; next_no int; cyc int; rnd int;
begin
  err := _check_admin(p_admin_pin);
  if err is not null then return _fail(err); end if;
  if not exists (select 1 from seasons where id = p_season) then return _fail('Season not found'); end if;
  if p_matches is null or jsonb_typeof(p_matches) <> 'array' then return _fail('Add 1 to 10 matches.'); end if;
  cnt := jsonb_array_length(p_matches);
  if cnt < 1 or cnt > 10 then return _fail('Add 1 to 10 matches.'); end if;
  select count(*) into bad from jsonb_array_elements(p_matches) e
   where (e->>'home') is null or (e->>'away') is null or (e->>'home') = (e->>'away')
      or not exists (select 1 from entries where season_id = p_season and player_id = (e->>'home')::uuid)
      or not exists (select 1 from entries where season_id = p_season and player_id = (e->>'away')::uuid);
  if bad > 0 then return _fail('Pick two different players from this season for every match.'); end if;
  if (select count(distinct x) from jsonb_array_elements(p_matches) e, lateral (values (e->>'home'), (e->>'away')) v(x)) <> cnt * 2 then
    return _fail('A player can only play once per slot.');
  end if;
  select coalesce(max(slot), 0) + 1, coalesce(max(match_no), 0) + 1, coalesce(max(cycle), 1), coalesce(max(round), 0) + 1
    into new_slot, next_no, cyc, rnd from matches where season_id = p_season;
  insert into slots (season_id, slot_no) values (p_season, new_slot);
  insert into matches (season_id, match_no, slot, round, cycle, home_entry_id, away_entry_id)
  select p_season, next_no + t.ord - 1, new_slot, rnd, cyc, he.id, ae.id
  from jsonb_array_elements(p_matches) with ordinality as t(e, ord)
  join entries he on he.season_id = p_season and he.player_id = (t.e->>'home')::uuid
  join entries ae on ae.season_id = p_season and ae.player_id = (t.e->>'away')::uuid;
  return jsonb_build_object('ok', true, 'slot', new_slot);
end $$;

-- Add another full cycle: a copy of cycle 1 with the new cycle number. Odd cycles keep cycle 1's home/away, even cycles swap it.
create or replace function add_cycle(p_season uuid, p_admin_pin text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare err text; base_slots int; max_slot int; max_no int; new_cycle int;
begin
  err := _check_admin(p_admin_pin);
  if err is not null then return _fail(err); end if;
  if not exists (select 1 from seasons where id = p_season) then return _fail('Season not found'); end if;
  select count(distinct slot) into base_slots from matches where season_id = p_season and cycle = 1;
  if base_slots = 0 then return _fail('There is no first cycle to copy.'); end if;
  select max(cycle) + 1, max(slot), max(match_no) into new_cycle, max_slot, max_no from matches where season_id = p_season;
  insert into slots (season_id, slot_no) select p_season, max_slot + g from generate_series(1, base_slots) g;
  insert into matches (season_id, match_no, slot, round, cycle, home_entry_id, away_entry_id)
  select p_season, max_no + row_number() over (order by match_no), max_slot + dense_rank() over (order by slot), round, new_cycle,
         case when new_cycle % 2 = 1 then home_entry_id else away_entry_id end,
         case when new_cycle % 2 = 1 then away_entry_id else home_entry_id end
  from matches where season_id = p_season and cycle = 1;
  return jsonb_build_object('ok', true, 'cycle', new_cycle);
end $$;

-- Undo: remove the LAST slot, only if nothing in it has been played.
create or replace function remove_slot(p_season uuid, p_slot int, p_admin_pin text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare err text;
begin
  err := _check_admin(p_admin_pin);
  if err is not null then return _fail(err); end if;
  if p_slot <> (select max(slot_no) from slots where season_id = p_season) then return _fail('Only the last slot can be removed.'); end if;
  if (select count(*) from slots where season_id = p_season) <= 1 then return _fail('A season needs at least one slot.'); end if;
  if exists (select 1 from matches where season_id = p_season and slot = p_slot and status = 'final') then
    return _fail('That slot has played matches. Undo those results first.');
  end if;
  delete from matches where season_id = p_season and slot = p_slot;   -- pending submissions and predictions go with it
  delete from slots where season_id = p_season and slot_no = p_slot;
  return jsonb_build_object('ok', true);
end $$;

grant execute on function add_slot(uuid, jsonb, text), add_cycle(uuid, text), remove_slot(uuid, int, text) to anon, authenticated;

-- Admin can read every prediction, including those still hidden from players. PIN-checked.
create or replace function admin_predictions(p_season uuid, p_admin_pin text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare err text;
begin
  err := _check_admin(p_admin_pin);
  if err is not null then return _fail(err); end if;
  return jsonb_build_object('ok', true, 'predictions', coalesce((
    select jsonb_agg(jsonb_build_object('id', pr.id, 'matchId', pr.match_id, 'playerId', pr.player_id,
                                        'hg', pr.home_goals, 'ag', pr.away_goals, 'points', pr.points))
    from predictions pr join matches m on m.id = pr.match_id where m.season_id = p_season), '[]'::jsonb));
end $$;
grant execute on function admin_predictions(uuid, text) to anon, authenticated;

-- ---------- Title pick (weekly guess at the champion) ----------
-- Title pick: each player says who they think wins the league. One pick per player per season,
-- changeable any time while the season is live. Public by design: it is a guess, not a score.
create table if not exists title_picks (
  season_id uuid not null references seasons on delete cascade,
  player_id uuid not null references players on delete cascade,
  pick_id uuid not null references players on delete cascade,
  updated_at timestamptz not null default now(),
  primary key (season_id, player_id)
);
alter table title_picks enable row level security;
drop policy if exists read_all on title_picks;
create policy read_all on title_picks for select using (true);
grant select on title_picks to anon, authenticated;

create or replace function set_title_pick(p_season uuid, p_player uuid, p_pin text, p_pick uuid)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare err text; st text;
begin
  err := _check_pin(p_player, p_pin);
  if err is not null then return _fail(err); end if;
  select status into st from seasons where id = p_season;
  if st is null then return _fail('Season not found'); end if;
  if st <> 'live' then return _fail('This season is finished.'); end if;
  if not exists (select 1 from entries where season_id = p_season and player_id = p_player) then return _fail('You are not in this season.'); end if;
  if not exists (select 1 from entries where season_id = p_season and player_id = p_pick) then return _fail('That player is not in this season.'); end if;
  insert into title_picks (season_id, player_id, pick_id) values (p_season, p_player, p_pick)
  on conflict (season_id, player_id) do update set pick_id = excluded.pick_id, updated_at = now();
  return jsonb_build_object('ok', true);
end $$;

alter publication supabase_realtime add table title_picks;

-- ---------- Odds and fake-coin bets (also in migrations/20261216_bets.sql) ----------
-- Odds and fake-coin bets. Nobody stakes real money: coins are a score, not currency.
-- Settlement is never stored. Whether a slip won is worked out from the match results each time, so
-- correcting a result on the Admin page fixes every slip that depended on it. The rules are repeated in
-- src/lib/bets.js (the page and the tests) and must stay in step with the functions below.

-- The odds the admin published for a game. place_bet reads its prices from here and never from the browser,
-- so a player cannot invent their own odds.
create table if not exists match_odds (
  match_id uuid primary key references matches on delete cascade,
  home numeric(6,2) not null, draw numeric(6,2) not null, away numeric(6,2) not null,
  line numeric(4,1) not null,
  over numeric(6,2) not null, under numeric(6,2) not null,
  published_at timestamptz not null default now(),
  check (least(home, draw, away, over, under) >= 1.01 and greatest(home, draw, away, over, under) <= 99)
);

create table if not exists bet_slips (
  id uuid primary key default gen_random_uuid(),
  season_id uuid not null references seasons on delete cascade,
  player_id uuid not null references players on delete cascade,
  stake int not null check (stake >= 10),
  total_odds numeric(10,2) not null check (total_odds >= 1.01),
  placed_at timestamptz not null default now()
);
create index if not exists bet_slips_season on bet_slips (season_id, player_id);

create table if not exists bet_legs (
  slip_id uuid not null references bet_slips on delete cascade,
  match_id uuid not null references matches on delete cascade,
  market text not null check (market in ('result', 'total')),
  pick text not null check (pick in ('H', 'D', 'A', 'O', 'U')),
  odds numeric(6,2) not null,
  line numeric(4,1),
  primary key (slip_id, match_id),
  check ((market = 'result' and pick in ('H','D','A')) or (market = 'total' and pick in ('O','U') and line is not null))
);

alter table match_odds enable row level security;
alter table bet_slips enable row level security;
alter table bet_legs enable row level security;
drop policy if exists read_all on match_odds; create policy read_all on match_odds for select using (true);
drop policy if exists read_all on bet_slips; create policy read_all on bet_slips for select using (true);
drop policy if exists read_all on bet_legs; create policy read_all on bet_legs for select using (true);
revoke all on match_odds, bet_slips, bet_legs from anon, authenticated;
grant select on match_odds, bet_slips, bet_legs to anon, authenticated;

-- Coins a player can still stake: 1000 to start, plus settled wins, minus settled losses, minus stakes still open.
create or replace function _bet_free_coins(p_season uuid, p_player uuid) returns int
language sql stable security definer set search_path = public as $$
  with leg as (
    select l.slip_id,
      case when m.status <> 'final' then 'pending'
           when l.market = 'result' then case when l.pick = case when m.home_goals > m.away_goals then 'H' when m.home_goals = m.away_goals then 'D' else 'A' end then 'won' else 'lost' end
           else case when l.pick = case when m.home_goals + m.away_goals > l.line then 'O' else 'U' end then 'won' else 'lost' end end as r
    from bet_legs l join matches m on m.id = l.match_id
  ), slip as (
    select s.id, s.stake, s.total_odds,
      case when bool_or(leg.r = 'lost') then 'lost' when bool_and(leg.r = 'won') then 'won' else 'pending' end as st
    from bet_slips s join leg on leg.slip_id = s.id
    where s.season_id = p_season and s.player_id = p_player
    group by s.id, s.stake, s.total_odds
  )
  select (1000 + coalesce(sum(case st when 'won' then floor(stake * total_odds)::int - stake else -stake end), 0))::int from slip
$$;

-- Admin publishes odds for the unplayed games (the page works them out and sends them). Re-publishing refreshes
-- games whose slot has not started; once a slot starts its odds are frozen, because bets were placed against them.
create or replace function publish_odds(p_season uuid, p_admin_pin text, p_odds jsonb) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare err text; o jsonb; n int := 0; m matches%rowtype;
begin
  err := _check_admin(p_admin_pin);
  if err is not null then return _fail(err); end if;
  if jsonb_typeof(p_odds) <> 'array' then return _fail('Odds must be a list.'); end if;
  for o in select * from jsonb_array_elements(p_odds) loop
    select * into m from matches where id = (o->>'match')::uuid and season_id = p_season;
    if not found or m.status = 'final' then continue; end if;
    if exists (select 1 from slots where season_id = p_season and slot_no = m.slot and started_at is not null) then continue; end if;
    -- Bets already placed on a game keep the odds they were placed at (copied onto the leg), so changing these is safe.
    insert into match_odds (match_id, home, draw, away, line, over, under)
    values (m.id, (o->>'home')::numeric, (o->>'draw')::numeric, (o->>'away')::numeric, (o->>'line')::numeric, (o->>'over')::numeric, (o->>'under')::numeric)
    on conflict (match_id) do update set home = excluded.home, draw = excluded.draw, away = excluded.away,
      line = excluded.line, over = excluded.over, under = excluded.under, published_at = now();
    n := n + 1;
  end loop;
  return jsonb_build_object('ok', true, 'published', n);
end $$;

-- One slip: p_legs = [{match, market: 'result'|'total', pick: 'H'|'D'|'A'|'O'|'U'}]. Prices come from match_odds.
create or replace function place_bet(p_season uuid, p_player uuid, p_pin text, p_stake int, p_legs jsonb) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare err text; st text; leg jsonb; m matches%rowtype; od match_odds%rowtype; price numeric; ln numeric;
        total numeric := 1; slip uuid; n int; seen uuid[] := '{}'; mk text; pk text;
begin
  err := _check_pin(p_player, p_pin);
  if err is not null then return _fail(err); end if;
  select status into st from seasons where id = p_season;
  if st is null then return _fail('Season not found'); end if;
  if st <> 'live' then return _fail('This season is finished.'); end if;
  if not exists (select 1 from entries where season_id = p_season and player_id = p_player) then return _fail('You are not in this season.'); end if;
  if p_stake is null or p_stake < 10 then return _fail('The smallest stake is 10 coins.'); end if;
  if jsonb_typeof(p_legs) <> 'array' then return _fail('Pick at least one outcome.'); end if;
  n := jsonb_array_length(p_legs);
  if n < 1 then return _fail('Pick at least one outcome.'); end if;
  if n > 8 then return _fail('A slip can have at most 8 picks.'); end if;
  if p_stake > _bet_free_coins(p_season, p_player) then return _fail('You do not have that many free coins.'); end if;

  -- Validate every leg and multiply the odds before writing anything.
  for leg in select * from jsonb_array_elements(p_legs) loop
    select * into m from matches where id = (leg->>'match')::uuid and season_id = p_season;
    if not found then return _fail('Game not found.'); end if;
    if m.id = any(seen) then return _fail('Only one pick per game in a multi.'); end if;
    seen := seen || m.id;
    if m.status = 'final' then return _fail('Match ' || m.match_no || ' is already played.'); end if;
    if exists (select 1 from slots where season_id = p_season and slot_no = m.slot and started_at is not null) then
      return _fail('Betting is closed for slot ' || m.slot || '.');
    end if;
    select * into od from match_odds where match_id = m.id;
    if not found then return _fail('No odds yet for match ' || m.match_no || '.'); end if;
    mk := leg->>'market'; pk := leg->>'pick';
    if mk = 'result' and pk in ('H','D','A') then
      price := case pk when 'H' then od.home when 'D' then od.draw else od.away end; ln := null;
    elsif mk = 'total' and pk in ('O','U') then
      price := case pk when 'O' then od.over else od.under end; ln := od.line;
    else return _fail('Unknown pick.'); end if;
    total := total * price;
  end loop;

  insert into bet_slips (season_id, player_id, stake, total_odds) values (p_season, p_player, p_stake, greatest(1.01, round(total, 2))) returning id into slip;
  for leg in select * from jsonb_array_elements(p_legs) loop
    select * into od from match_odds where match_id = (leg->>'match')::uuid;
    mk := leg->>'market'; pk := leg->>'pick';
    insert into bet_legs (slip_id, match_id, market, pick, odds, line) values (slip, (leg->>'match')::uuid, mk, pk,
      case when mk = 'result' then (case pk when 'H' then od.home when 'D' then od.draw else od.away end) else (case pk when 'O' then od.over else od.under end) end,
      case when mk = 'total' then od.line else null end);
  end loop;
  return jsonb_build_object('ok', true, 'slip', slip);
end $$;

revoke execute on function _bet_free_coins from public, anon, authenticated;
grant execute on function publish_odds(uuid, text, jsonb), place_bet(uuid, uuid, text, int, jsonb) to anon, authenticated;
alter publication supabase_realtime add table match_odds, bet_slips, bet_legs;
-- Delete a season that has NOT been finished (a mistaken or abandoned one). Finished seasons are history
-- (awards, recaps, all-time stats) and are refused, so they can never be removed from the site.
-- Entries, slots, matches, submissions, predictions, title picks, odds and bets all cascade from the season row.
-- The WHERE is required: Supabase's pg_safeupdate rejects an unqualified delete.
create or replace function delete_season(p_season uuid, p_admin_pin text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare err text; st text;
begin
  err := _check_admin(p_admin_pin);
  if err is not null then return _fail(err); end if;
  select status into st from seasons where id = p_season;
  if st is null then return _fail('Season not found'); end if;
  if st = 'finished' then return _fail('A finished season is part of the league history and cannot be deleted.'); end if;
  delete from seasons where id = p_season;
  return jsonb_build_object('ok', true);
end $$;

grant execute on function delete_season(uuid, text) to anon, authenticated;
-- Friendlies: casual games between two league players, kept completely apart from the league.
-- Nothing here touches matches, seasons, odds, awards or recaps.
-- Flow: one player logs the score, the OTHER player confirms it with their own PIN. Only confirmed games count.
-- Players are matched by id and must have played in at least one season (a "registered league player").
-- Every write goes through these PIN-checked functions; the browser can only read the table.

create table friendlies (
  id uuid primary key default gen_random_uuid(),
  home_id uuid not null references players on delete cascade,     -- the player who logged it
  away_id uuid not null references players on delete cascade,     -- the opponent, who must confirm
  home_goals int not null check (home_goals between 0 and 30),
  away_goals int not null check (away_goals between 0 and 30),
  status text not null default 'pending' check (status in ('pending', 'confirmed')),
  created_at timestamptz not null default now(),
  confirmed_at timestamptz,
  check (home_id <> away_id)
);
create index friendlies_status_created on friendlies (status, created_at desc);

alter table friendlies enable row level security;
create policy read_all on friendlies for select using (true);
revoke all on friendlies from anon, authenticated;
grant select on friendlies to anon, authenticated;
alter publication supabase_realtime add table friendlies;

-- p_my_goals / p_their_goals: the submitter says how many THEY scored and how many the opponent scored.
create or replace function friendly_submit(p_player uuid, p_pin text, p_opponent uuid, p_my_goals int, p_their_goals int)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare err text;
begin
  err := _check_pin(p_player, p_pin);
  if err is not null then return _fail(err); end if;
  if p_opponent is null or p_opponent = p_player then return _fail('Pick an opponent who is not you.'); end if;
  if p_my_goals is null or p_their_goals is null or p_my_goals < 0 or p_their_goals < 0 or p_my_goals > 30 or p_their_goals > 30 then
    return _fail('Enter scores between 0 and 30.');
  end if;
  -- Registered league players only: both must have a place in some season, and neither is the admin account.
  if exists (select 1 from players where id in (p_player, p_opponent) and is_admin) then return _fail('Friendlies are for league players.'); end if;
  if (select count(distinct player_id) from entries where player_id in (p_player, p_opponent)) <> 2 then
    return _fail('Both players must have played in the league.');
  end if;
  -- A light brake against spam: at most 5 waiting games from one person.
  if (select count(*) from friendlies where home_id = p_player and status = 'pending') >= 5 then
    return _fail('You already have 5 friendlies waiting for confirmation.');
  end if;
  insert into friendlies (home_id, away_id, home_goals, away_goals) values (p_player, p_opponent, p_my_goals, p_their_goals);
  return jsonb_build_object('ok', true);
end $$;

-- Only the opponent can confirm: the person who logged it cannot vouch for their own score.
create or replace function friendly_confirm(p_id uuid, p_player uuid, p_pin text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare err text; f friendlies%rowtype;
begin
  err := _check_pin(p_player, p_pin);
  if err is not null then return _fail(err); end if;
  select * into f from friendlies where id = p_id for update;
  if not found then return _fail('That friendly no longer exists.'); end if;
  if f.status = 'confirmed' then return _fail('Already confirmed.'); end if;
  if f.away_id <> p_player then return _fail('Only the opponent can confirm this score.'); end if;
  update friendlies set status = 'confirmed', confirmed_at = now() where id = p_id;
  return jsonb_build_object('ok', true);
end $$;

-- A waiting friendly can be dropped by either player: the opponent rejects it, the submitter cancels it.
create or replace function friendly_drop(p_id uuid, p_player uuid, p_pin text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare err text; f friendlies%rowtype;
begin
  err := _check_pin(p_player, p_pin);
  if err is not null then return _fail(err); end if;
  select * into f from friendlies where id = p_id for update;
  if not found then return _fail('That friendly no longer exists.'); end if;
  if f.status = 'confirmed' then return _fail('A confirmed friendly can only be removed by the admin.'); end if;
  if p_player not in (f.home_id, f.away_id) then return _fail('Only the two players can remove this.'); end if;
  delete from friendlies where id = p_id;
  return jsonb_build_object('ok', true);
end $$;

-- The admin can remove any friendly, for a wrong score that both players agreed to.
create or replace function friendly_admin_delete(p_id uuid, p_admin_pin text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare err text;
begin
  err := _check_admin(p_admin_pin);
  if err is not null then return _fail(err); end if;
  delete from friendlies where id = p_id;
  return jsonb_build_object('ok', true);
end $$;

grant execute on function friendly_submit(uuid, text, uuid, int, int), friendly_confirm(uuid, uuid, text),
  friendly_drop(uuid, uuid, text), friendly_admin_delete(uuid, text) to anon, authenticated;
-- Match highlights: a player snaps the post-match screen, an AI reads the score, goal times and stats, and the
-- result rides along with the normal submission. The league still needs admin approval; a friendly still needs the
-- opponent's confirmation. Stats and the picture are only copied onto the match when it is approved.
-- `stats` is jsonb shaped by src/lib/highlights.js; the database only caps its size and checks the picture name.

alter table matches add column stats jsonb, add column image_path text;
alter table submissions add column stats jsonb, add column image_path text;
alter table friendlies add column stats jsonb, add column image_path text;

-- One place that judges the optional extras, so every writer agrees.
create or replace function _highlights_ok(p_stats jsonb, p_image text) returns text
language sql immutable as $$
  select case
    when p_stats is not null and (jsonb_typeof(p_stats) <> 'object' or length(p_stats::text) > 8000) then 'Highlights data is too large.'
    when p_image is not null and p_image !~ '^[0-9a-f-]{36}\.jpg$' then 'Bad picture name.'
    else null end
$$;

-- Picture storage. The bucket takes only small JPEGs; the site shrinks every screenshot before upload.
-- Anyone may add a file (the browser holds no login), nobody may overwrite or delete one.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('highlights', 'highlights', true, 1048576, array['image/jpeg']) on conflict (id) do nothing;
drop policy if exists highlights_insert on storage.objects;
create policy highlights_insert on storage.objects for insert to anon, authenticated with check (bucket_id = 'highlights');

-- The reader endpoint asks this before spending money on a picture.
create or replace function verify_player(p_player uuid, p_pin text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare err text;
begin
  err := _check_pin(p_player, p_pin);
  if err is not null then return _fail(err); end if;
  return jsonb_build_object('ok', true);
end $$;

-- submit_score and friendly_submit gain two optional arguments, so the old signatures must go
-- or Postgres keeps both and the new columns are never written.
drop function if exists submit_score(uuid, uuid, text, int, int, text, text);
create or replace function submit_score(p_match uuid, p_player uuid, p_pin text, p_hg int, p_ag int, p_home_club text, p_away_club text, p_stats jsonb default null, p_image text default null)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare err text; m matches%rowtype; he entries%rowtype; ae entries%rowtype;
begin
  err := _check_pin(p_player, p_pin);
  if err is not null then return _fail(err); end if;
  err := _highlights_ok(p_stats, p_image);
  if err is not null then return _fail(err); end if;
  select * into m from matches where id = p_match;
  if not found then return _fail('Match not found'); end if;
  if m.status = 'final' then return _fail('This match already has an approved result. Ask the admin to correct it.'); end if;
  select * into he from entries where id = m.home_entry_id;
  select * into ae from entries where id = m.away_entry_id;
  if p_player not in (he.player_id, ae.player_id) then return _fail('You can only submit a score for a match you play in.'); end if;
  if p_hg is null or p_ag is null or p_hg < 0 or p_ag < 0 or p_hg > 30 or p_ag > 30 then return _fail('Enter a score between 0 and 30.'); end if;
  if p_home_club is not null and cardinality(he.clubs) > 0 and not (p_home_club = any(he.clubs)) then return _fail('Home club is not one of that player''s clubs.'); end if;
  if p_away_club is not null and cardinality(ae.clubs) > 0 and not (p_away_club = any(ae.clubs)) then return _fail('Away club is not one of that player''s clubs.'); end if;

  delete from submissions where match_id = p_match and status = 'pending';
  insert into submissions (match_id, home_goals, away_goals, home_club, away_club, submitted_by, stats, image_path)
  values (p_match, p_hg, p_ag, p_home_club, p_away_club, p_player, p_stats, p_image);
  return jsonb_build_object('ok', true);
end $$;

drop function if exists friendly_submit(uuid, text, uuid, int, int);
create or replace function friendly_submit(p_player uuid, p_pin text, p_opponent uuid, p_my_goals int, p_their_goals int, p_stats jsonb default null, p_image text default null)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare err text;
begin
  err := _check_pin(p_player, p_pin);
  if err is not null then return _fail(err); end if;
  err := _highlights_ok(p_stats, p_image);
  if err is not null then return _fail(err); end if;
  if p_opponent is null or p_opponent = p_player then return _fail('Pick an opponent who is not you.'); end if;
  if p_my_goals is null or p_their_goals is null or p_my_goals < 0 or p_their_goals < 0 or p_my_goals > 30 or p_their_goals > 30 then
    return _fail('Enter scores between 0 and 30.');
  end if;
  if exists (select 1 from players where id in (p_player, p_opponent) and is_admin) then return _fail('Friendlies are for league players.'); end if;
  if (select count(distinct player_id) from entries where player_id in (p_player, p_opponent)) <> 2 then
    return _fail('Both players must have played in the league.');
  end if;
  if (select count(*) from friendlies where home_id = p_player and status = 'pending') >= 5 then
    return _fail('You already have 5 friendlies waiting for confirmation.');
  end if;
  insert into friendlies (home_id, away_id, home_goals, away_goals, stats, image_path) values (p_player, p_opponent, p_my_goals, p_their_goals, p_stats, p_image);
  return jsonb_build_object('ok', true);
end $$;

-- Approving copies the picture and stats onto the match. An admin typing a different score discards them,
-- because goal times that no longer add up to the score would make wrong awards.
create or replace function approve_submission(p_sub uuid, p_admin_pin text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare err text; s submissions%rowtype;
begin
  err := _check_admin(p_admin_pin);
  if err is not null then return _fail(err); end if;
  select * into s from submissions where id = p_sub and status = 'pending';
  if not found then return _fail('That submission is no longer pending.'); end if;
  perform _finalize(s.match_id, s.home_goals, s.away_goals, s.home_club, s.away_club);
  update matches set stats = s.stats, image_path = s.image_path where id = s.match_id;
  update submissions set status = 'approved', reviewed_at = now() where id = p_sub;
  return jsonb_build_object('ok', true);
end $$;

create or replace function edit_and_approve(p_sub uuid, p_admin_pin text, p_hg int, p_ag int, p_home_club text, p_away_club text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare err text; s submissions%rowtype; same boolean;
begin
  err := _check_admin(p_admin_pin);
  if err is not null then return _fail(err); end if;
  if p_hg is null or p_ag is null or p_hg < 0 or p_ag < 0 or p_hg > 30 or p_ag > 30 then return _fail('Enter a score between 0 and 30.'); end if;
  select * into s from submissions where id = p_sub and status = 'pending';
  if not found then return _fail('That submission is no longer pending.'); end if;
  same := (s.home_goals = p_hg and s.away_goals = p_ag);
  perform _finalize(s.match_id, p_hg, p_ag, p_home_club, p_away_club);
  update matches set stats = case when same then s.stats end, image_path = case when same then s.image_path end where id = s.match_id;
  update submissions set status = 'approved', reviewed_at = now(), home_goals = p_hg, away_goals = p_ag,
         home_club = p_home_club, away_club = p_away_club where id = p_sub;
  return jsonb_build_object('ok', true);
end $$;

create or replace function admin_set_result(p_match uuid, p_admin_pin text, p_hg int, p_ag int, p_home_club text, p_away_club text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare err text;
begin
  err := _check_admin(p_admin_pin);
  if err is not null then return _fail(err); end if;
  if p_hg is null or p_ag is null or p_hg < 0 or p_ag < 0 or p_hg > 30 or p_ag > 30 then return _fail('Enter a score between 0 and 30.'); end if;
  if not exists (select 1 from matches where id = p_match) then return _fail('Match not found'); end if;
  perform _finalize(p_match, p_hg, p_ag, p_home_club, p_away_club);
  update matches set stats = null, image_path = null where id = p_match;
  update submissions set status = 'rejected', reviewed_at = now() where match_id = p_match and status = 'pending';
  return jsonb_build_object('ok', true);
end $$;

create or replace function clear_result(p_match uuid, p_admin_pin text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare err text;
begin
  err := _check_admin(p_admin_pin);
  if err is not null then return _fail(err); end if;
  update matches set home_goals = null, away_goals = null, home_club = null, away_club = null,
         status = 'scheduled', approved_at = null, stats = null, image_path = null where id = p_match;
  update predictions set points = null where match_id = p_match;
  return jsonb_build_object('ok', true);
end $$;

grant execute on function submit_score(uuid, uuid, text, int, int, text, text, jsonb, text),
  friendly_submit(uuid, text, uuid, int, int, jsonb, text), verify_player(uuid, text) to anon, authenticated;
revoke execute on function _highlights_ok from public, anon, authenticated;
-- Friendlies no longer need the opponent to confirm: one player logs it and it counts straight away.
-- The status column stays (existing rows are 'confirmed'); nothing creates 'pending' any more.
-- Because nobody double-checks the score now, the old "5 waiting" brake becomes a daily one:
-- at most 10 friendlies a day from one person. The admin can still delete any friendly.

update friendlies set status = 'confirmed', confirmed_at = coalesce(confirmed_at, now()) where status = 'pending';

drop function if exists friendly_confirm(uuid, uuid, text);
drop function if exists friendly_drop(uuid, uuid, text);

create or replace function friendly_submit(p_player uuid, p_pin text, p_opponent uuid, p_my_goals int, p_their_goals int, p_stats jsonb default null, p_image text default null)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare err text;
begin
  err := _check_pin(p_player, p_pin);
  if err is not null then return _fail(err); end if;
  err := _highlights_ok(p_stats, p_image);
  if err is not null then return _fail(err); end if;
  if p_opponent is null or p_opponent = p_player then return _fail('Pick an opponent who is not you.'); end if;
  if p_my_goals is null or p_their_goals is null or p_my_goals < 0 or p_their_goals < 0 or p_my_goals > 30 or p_their_goals > 30 then
    return _fail('Enter scores between 0 and 30.');
  end if;
  if exists (select 1 from players where id in (p_player, p_opponent) and is_admin) then return _fail('Friendlies are for league players.'); end if;
  if (select count(distinct player_id) from entries where player_id in (p_player, p_opponent)) <> 2 then
    return _fail('Both players must have played in the league.');
  end if;
  if (select count(*) from friendlies where home_id = p_player and created_at > now() - interval '1 day') >= 10 then
    return _fail('That is 10 friendlies in a day. Try again tomorrow, or ask the admin.');
  end if;
  insert into friendlies (home_id, away_id, home_goals, away_goals, stats, image_path, status, confirmed_at)
  values (p_player, p_opponent, p_my_goals, p_their_goals, p_stats, p_image, 'confirmed', now());
  return jsonb_build_object('ok', true);
end $$;

-- Admin can correct a friendly's score (see 20261220_friendlies_no_confirm.sql).
create or replace function friendly_admin_edit(p_id uuid, p_admin_pin text, p_home_goals int, p_away_goals int) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare err text;
begin
  err := _check_admin(p_admin_pin);
  if err is not null then return _fail(err); end if;
  if p_home_goals is null or p_away_goals is null or p_home_goals < 0 or p_away_goals < 0 or p_home_goals > 30 or p_away_goals > 30 then
    return _fail('Enter scores between 0 and 30.');
  end if;
  update friendlies set home_goals = p_home_goals, away_goals = p_away_goals,
         stats = case when stats is null then null else jsonb_set(stats, '{goals}', '[]'::jsonb) end
   where id = p_id;
  if not found then return _fail('That friendly no longer exists.'); end if;
  return jsonb_build_object('ok', true);
end $$;
grant execute on function friendly_admin_edit(uuid, text, int, int) to anon, authenticated;


-- ======================================================================
-- From migrations/20261220_friendlies_no_confirm.sql
-- ======================================================================
-- Friendlies no longer need the opponent to confirm: one player logs it and it counts straight away.
-- The status column stays (existing rows are 'confirmed'); nothing creates 'pending' any more.
-- Because nobody double-checks the score now, the old "5 waiting" brake becomes a daily one:
-- at most 10 friendlies a day from one person. The admin can still delete any friendly.

update friendlies set status = 'confirmed', confirmed_at = coalesce(confirmed_at, now()) where status = 'pending';

drop function if exists friendly_confirm(uuid, uuid, text);
drop function if exists friendly_drop(uuid, uuid, text);

create or replace function friendly_submit(p_player uuid, p_pin text, p_opponent uuid, p_my_goals int, p_their_goals int, p_stats jsonb default null, p_image text default null)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare err text;
begin
  err := _check_pin(p_player, p_pin);
  if err is not null then return _fail(err); end if;
  err := _highlights_ok(p_stats, p_image);
  if err is not null then return _fail(err); end if;
  if p_opponent is null or p_opponent = p_player then return _fail('Pick an opponent who is not you.'); end if;
  if p_my_goals is null or p_their_goals is null or p_my_goals < 0 or p_their_goals < 0 or p_my_goals > 30 or p_their_goals > 30 then
    return _fail('Enter scores between 0 and 30.');
  end if;
  if exists (select 1 from players where id in (p_player, p_opponent) and is_admin) then return _fail('Friendlies are for league players.'); end if;
  if (select count(distinct player_id) from entries where player_id in (p_player, p_opponent)) <> 2 then
    return _fail('Both players must have played in the league.');
  end if;
  if (select count(*) from friendlies where home_id = p_player and created_at > now() - interval '1 day') >= 10 then
    return _fail('That is 10 friendlies in a day. Try again tomorrow, or ask the admin.');
  end if;
  insert into friendlies (home_id, away_id, home_goals, away_goals, stats, image_path, status, confirmed_at)
  values (p_player, p_opponent, p_my_goals, p_their_goals, p_stats, p_image, 'confirmed', now());
  return jsonb_build_object('ok', true);
end $$;

-- Admin can correct a friendly's score. Goal times are dropped because they would no longer add up.
create or replace function friendly_admin_edit(p_id uuid, p_admin_pin text, p_home_goals int, p_away_goals int) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare err text;
begin
  err := _check_admin(p_admin_pin);
  if err is not null then return _fail(err); end if;
  if p_home_goals is null or p_away_goals is null or p_home_goals < 0 or p_away_goals < 0 or p_home_goals > 30 or p_away_goals > 30 then
    return _fail('Enter scores between 0 and 30.');
  end if;
  update friendlies set home_goals = p_home_goals, away_goals = p_away_goals,
         stats = case when stats is null then null else jsonb_set(stats, '{goals}', '[]'::jsonb) end
   where id = p_id;
  if not found then return _fail('That friendly no longer exists.'); end if;
  return jsonb_build_object('ok', true);
end $$;
grant execute on function friendly_admin_edit(uuid, text, int, int) to anon, authenticated;


-- ======================================================================
-- From migrations/20261221_auto_approve_deadlines.sql
-- ======================================================================
-- Auto-approve, slot deadlines and 3-0 forfeits.
--  * app_config 'auto_approve': when 'true', a submitted score counts straight away (no admin approval).
--  * slots.deadline: when a slot's games must be played by. Shown as a countdown; reminders use it.
--  * matches.forfeit: 'home' or 'away' = that player didn't show and lost 0-3 / 3-0. Stats skip forfeits.

insert into app_config values ('auto_approve', 'false') on conflict (key) do nothing;
alter table slots add column if not exists deadline timestamptz;
alter table matches add column if not exists forfeit text check (forfeit in ('home', 'away'));

-- Admin switches. Only these keys can be changed from the site.
create or replace function admin_set_config(p_key text, p_value text, p_admin_pin text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare err text;
begin
  err := _check_admin(p_admin_pin);
  if err is not null then return _fail(err); end if;
  if p_key not in ('auto_approve', 'predict_own_match') or p_value not in ('true', 'false') then return _fail('Unknown setting.'); end if;
  insert into app_config values (p_key, p_value) on conflict (key) do update set value = excluded.value;
  return jsonb_build_object('ok', true);
end $$;

-- Same checks as before; with auto_approve on, the score is final at once.
create or replace function submit_score(p_match uuid, p_player uuid, p_pin text, p_hg int, p_ag int, p_home_club text, p_away_club text, p_stats jsonb default null, p_image text default null)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare err text; m matches%rowtype; he entries%rowtype; ae entries%rowtype; auto boolean;
begin
  err := _check_pin(p_player, p_pin);
  if err is not null then return _fail(err); end if;
  err := _highlights_ok(p_stats, p_image);
  if err is not null then return _fail(err); end if;
  select * into m from matches where id = p_match;
  if not found then return _fail('Match not found'); end if;
  if m.status = 'final' then return _fail('This match already has a result. Ask the admin to correct it.'); end if;
  select * into he from entries where id = m.home_entry_id;
  select * into ae from entries where id = m.away_entry_id;
  if p_player not in (he.player_id, ae.player_id) then return _fail('You can only submit a score for a match you play in.'); end if;
  if p_hg is null or p_ag is null or p_hg < 0 or p_ag < 0 or p_hg > 30 or p_ag > 30 then return _fail('Enter a score between 0 and 30.'); end if;
  if p_home_club is not null and cardinality(he.clubs) > 0 and not (p_home_club = any(he.clubs)) then return _fail('Home club is not one of that player''s clubs.'); end if;
  if p_away_club is not null and cardinality(ae.clubs) > 0 and not (p_away_club = any(ae.clubs)) then return _fail('Away club is not one of that player''s clubs.'); end if;

  auto := coalesce((select value from app_config where key = 'auto_approve'), 'false') = 'true';
  delete from submissions where match_id = p_match and status = 'pending';
  insert into submissions (match_id, home_goals, away_goals, home_club, away_club, submitted_by, stats, image_path, status, reviewed_at)
  values (p_match, p_hg, p_ag, p_home_club, p_away_club, p_player, p_stats, p_image,
          case when auto then 'approved' else 'pending' end, case when auto then now() end);
  if auto then
    perform _finalize(p_match, p_hg, p_ag, p_home_club, p_away_club);
    update matches set stats = p_stats, image_path = p_image, forfeit = null where id = p_match;
  end if;
  return jsonb_build_object('ok', true, 'final', auto);
end $$;

-- 3-0 to the player who showed up. p_loser is 'home' or 'away'.
create or replace function admin_forfeit(p_match uuid, p_loser text, p_admin_pin text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare err text;
begin
  err := _check_admin(p_admin_pin);
  if err is not null then return _fail(err); end if;
  if p_loser not in ('home', 'away') then return _fail('Pick who did not show.'); end if;
  if not exists (select 1 from matches where id = p_match) then return _fail('Match not found'); end if;
  if p_loser = 'home' then perform _finalize(p_match, 0, 3, null, null);
  else perform _finalize(p_match, 3, 0, null, null); end if;
  update matches set forfeit = p_loser, stats = null, image_path = null where id = p_match;
  update submissions set status = 'rejected', reviewed_at = now() where match_id = p_match and status = 'pending';
  return jsonb_build_object('ok', true);
end $$;

-- A typed result or an undo is never a forfeit.
create or replace function admin_set_result(p_match uuid, p_admin_pin text, p_hg int, p_ag int, p_home_club text, p_away_club text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare err text;
begin
  err := _check_admin(p_admin_pin);
  if err is not null then return _fail(err); end if;
  if p_hg is null or p_ag is null or p_hg < 0 or p_ag < 0 or p_hg > 30 or p_ag > 30 then return _fail('Enter a score between 0 and 30.'); end if;
  if not exists (select 1 from matches where id = p_match) then return _fail('Match not found'); end if;
  perform _finalize(p_match, p_hg, p_ag, p_home_club, p_away_club);
  update matches set forfeit = null where id = p_match;
  update submissions set status = 'rejected', reviewed_at = now() where match_id = p_match and status = 'pending';
  return jsonb_build_object('ok', true);
end $$;

create or replace function clear_result(p_match uuid, p_admin_pin text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare err text;
begin
  err := _check_admin(p_admin_pin);
  if err is not null then return _fail(err); end if;
  update matches set home_goals = null, away_goals = null, home_club = null, away_club = null,
         status = 'scheduled', approved_at = null, forfeit = null where id = p_match;
  update predictions set points = null where match_id = p_match;
  return jsonb_build_object('ok', true);
end $$;

create or replace function set_slot_deadline(p_season uuid, p_slot int, p_deadline timestamptz, p_admin_pin text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare err text;
begin
  err := _check_admin(p_admin_pin);
  if err is not null then return _fail(err); end if;
  update slots set deadline = p_deadline where season_id = p_season and slot_no = p_slot;
  if not found then return _fail('Slot not found'); end if;
  return jsonb_build_object('ok', true);
end $$;

grant execute on function admin_set_config(text, text, text), admin_forfeit(uuid, text, text),
  set_slot_deadline(uuid, int, timestamptz, text) to anon, authenticated;


-- ======================================================================
-- From migrations/20261222_cups.sql
-- ======================================================================
-- The cup (an event between seasons). The whole list of cups is one JSON row in app_config, key 'cups'.
-- Everyone can read it (app_config is public-read); only the admin can change it, through this function.
-- The site works out the bracket, the group tables and the champion from the scores, so nothing else is stored.
create or replace function admin_set_cups(p_cups text, p_admin_pin text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare err text; j jsonb;
begin
  err := _check_admin(p_admin_pin);
  if err is not null then return _fail(err); end if;
  begin j := p_cups::jsonb; exception when others then return _fail('That is not valid cup data.'); end;
  if jsonb_typeof(j) <> 'array' or jsonb_array_length(j) > 50 or length(p_cups) > 200000 then return _fail('That is not valid cup data.'); end if;
  insert into app_config values ('cups', p_cups) on conflict (key) do update set value = excluded.value;
  return jsonb_build_object('ok', true);
end $$;
grant execute on function admin_set_cups(text, text) to anon, authenticated;


-- ======================================================================
-- From migrations/20261223_audit_log.sql
-- ======================================================================
-- Audit log: who-changed-what for the admin. Written by triggers, so every path that changes a result,
-- a pending score, a PIN, a setting or a slot is recorded without touching the functions that do the work.
-- Nobody can read the table directly; only the admin, through admin_audit().
create table if not exists audit_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  action text not null,
  summary text not null
);
create index if not exists audit_log_at on audit_log (at desc);
alter table audit_log enable row level security;
revoke all on audit_log from anon, authenticated;

create or replace function _match_label(p_match uuid) returns text
language sql stable security definer set search_path = public as $$
  select '#' || m.match_no || ' (slot ' || m.slot || ') ' || hp.name || ' v ' || ap.name
  from matches m
  join entries he on he.id = m.home_entry_id join players hp on hp.id = he.player_id
  join entries ae on ae.id = m.away_entry_id join players ap on ap.id = ae.player_id
  where m.id = p_match
$$;

-- Logging must never get in the way of real work: if it ever fails, the score or setting still saves.
create or replace function _audit(p_action text, p_summary text) returns void
language plpgsql security definer set search_path = public as $$
begin
  insert into audit_log (action, summary) values (p_action, left(coalesce(p_summary, '(details unavailable)'), 300));
exception when others then
  null;
end $$;

create or replace function _audit_matches() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.forfeit is not null and new.forfeit is distinct from old.forfeit then
    perform _audit('forfeit', _match_label(new.id) || ': ' || new.home_goals || '-' || new.away_goals || ' (forfeit)');
  elsif new.status = 'final' and (old.status is distinct from 'final') then
    perform _audit('result', _match_label(new.id) || ': ' || new.home_goals || '-' || new.away_goals);
  elsif new.status = 'final' and (old.home_goals, old.away_goals) is distinct from (new.home_goals, new.away_goals) then
    perform _audit('result_changed', _match_label(new.id) || ': ' || old.home_goals || '-' || old.away_goals || ' changed to ' || new.home_goals || '-' || new.away_goals);
  elsif new.status <> 'final' and old.status = 'final' then
    perform _audit('result_cleared', _match_label(new.id) || ': the ' || old.home_goals || '-' || old.away_goals || ' result was removed');
  end if;
  return null;
end $$;
drop trigger if exists audit_matches on matches;
create trigger audit_matches after update on matches for each row execute function _audit_matches();

create or replace function _audit_submissions() returns trigger
language plpgsql security definer set search_path = public as $$
declare who text;
begin
  if tg_op = 'INSERT' then
    select name into who from players where id = new.submitted_by;
    perform _audit('submitted', who || ' sent ' || new.home_goals || '-' || new.away_goals || ' for ' || _match_label(new.match_id));
  elsif new.status is distinct from old.status and new.status in ('approved', 'rejected') then
    perform _audit(new.status, 'Score ' || new.home_goals || '-' || new.away_goals || ' ' || new.status || ' for ' || _match_label(new.match_id));
  end if;
  return null;
end $$;
drop trigger if exists audit_submissions on submissions;
create trigger audit_submissions after insert or update on submissions for each row execute function _audit_submissions();

create or replace function _audit_players() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.pin_hash is distinct from old.pin_hash then perform _audit('pin_reset', 'PIN changed for ' || new.name); end if;
  if new.name is distinct from old.name then perform _audit('renamed', old.name || ' renamed to ' || new.name); end if;
  return null;
end $$;
drop trigger if exists audit_players on players;
create trigger audit_players after update on players for each row execute function _audit_players();

create or replace function _audit_config() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' or new.value is distinct from old.value then
    perform _audit('setting', case when new.key = 'cups' then 'Cup data changed' else 'Setting ' || new.key || ' set to ' || new.value end);
  end if;
  return null;
end $$;
drop trigger if exists audit_config on app_config;
create trigger audit_config after insert or update on app_config for each row execute function _audit_config();

create or replace function _audit_slots() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.deadline is distinct from old.deadline then
    perform _audit('deadline', 'Slot ' || new.slot_no || ' deadline ' || coalesce('set to ' || to_char(new.deadline at time zone 'Africa/Lagos', 'DD Mon HH24:MI'), 'removed'));
  end if;
  if (new.started_at is null) is distinct from (old.started_at is null) then
    perform _audit('slot', 'Slot ' || new.slot_no || case when new.started_at is null then ' reopened for predictions' else ' started (predictions locked)' end);
  end if;
  return null;
end $$;
drop trigger if exists audit_slots on slots;
create trigger audit_slots after update on slots for each row execute function _audit_slots();

create or replace function admin_audit(p_admin_pin text, p_limit int default 200) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare err text;
begin
  err := _check_admin(p_admin_pin);
  if err is not null then return _fail(err); end if;
  return jsonb_build_object('ok', true, 'rows', coalesce((
    select jsonb_agg(jsonb_build_object('id', id, 'at', at, 'action', action, 'summary', summary) order by at desc, id desc)
    from (select * from audit_log order by at desc, id desc limit least(greatest(coalesce(p_limit, 200), 1), 500)) x), '[]'::jsonb));
end $$;
grant execute on function admin_audit(text, int) to anon, authenticated;


-- ======================================================================
-- From migrations/20261224_banter_challenges.sql
-- ======================================================================
-- Banter wall (comments on a match) and challenges (a direct dare or an open "who wants a game?").
-- Everyone can read both tables. Every write goes through a function that checks the player's PIN,
-- so nobody can post as someone else. The admin can delete any comment or challenge.

-- ------------------------------------------------------------------ banter wall
create table if not exists match_comments (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references matches on delete cascade,
  player_id uuid not null references players on delete cascade,
  body text not null check (char_length(body) between 1 and 280),
  created_at timestamptz not null default now()
);
create index if not exists match_comments_match on match_comments (match_id, created_at);
alter table match_comments enable row level security;
drop policy if exists read_all on match_comments;
create policy read_all on match_comments for select using (true);
grant select on match_comments to anon, authenticated;

create or replace function post_comment(p_match uuid, p_player uuid, p_pin text, p_body text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare err text; b text := btrim(coalesce(p_body, ''));
begin
  err := _check_pin(p_player, p_pin);
  if err is not null then return _fail(err); end if;
  if exists (select 1 from players where id = p_player and is_admin) or not exists (select 1 from entries where player_id = p_player) then
    return _fail('Banter is for league players.');
  end if;
  if char_length(b) < 1 or char_length(b) > 280 then return _fail('Write between 1 and 280 characters.'); end if;
  if not exists (select 1 from matches where id = p_match) then return _fail('Match not found.'); end if;
  if (select count(*) from match_comments where player_id = p_player and created_at > now() - interval '1 hour') >= 10 then
    return _fail('Slow down: 10 comments an hour is the limit.');
  end if;
  if exists (select 1 from match_comments where player_id = p_player and match_id = p_match and body = b and created_at > now() - interval '1 minute') then
    return _fail('You just said that.');
  end if;
  insert into match_comments (match_id, player_id, body) values (p_match, p_player, b);
  return jsonb_build_object('ok', true);
end $$;

create or replace function delete_comment(p_id uuid, p_player uuid, p_pin text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare err text;
begin
  err := _check_pin(p_player, p_pin);
  if err is not null then return _fail(err); end if;
  delete from match_comments where id = p_id and player_id = p_player;
  if not found then return _fail('You can only delete your own comments.'); end if;
  return jsonb_build_object('ok', true);
end $$;

create or replace function admin_delete_comment(p_id uuid, p_admin_pin text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare err text;
begin
  err := _check_admin(p_admin_pin);
  if err is not null then return _fail(err); end if;
  delete from match_comments where id = p_id;
  return jsonb_build_object('ok', true);
end $$;

-- ------------------------------------------------------------------ challenges
-- to_id null = open board (anyone can take it). status: open -> accepted -> played, or declined / cancelled.
create table if not exists challenges (
  id uuid primary key default gen_random_uuid(),
  from_id uuid not null references players on delete cascade,
  to_id uuid references players on delete cascade,
  message text check (message is null or char_length(message) <= 140),
  status text not null default 'open' check (status in ('open', 'accepted', 'declined', 'cancelled', 'played')),
  accepted_by uuid references players on delete set null,
  friendly_id uuid references friendlies on delete set null,
  created_at timestamptz not null default now(),
  responded_at timestamptz,
  check (to_id is null or to_id <> from_id)
);
create index if not exists challenges_status on challenges (status, created_at desc);
alter table challenges enable row level security;
drop policy if exists read_all on challenges;
create policy read_all on challenges for select using (true);
grant select on challenges to anon, authenticated;

create or replace function _league_player(p_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from entries where player_id = p_id) and not exists (select 1 from players where id = p_id and is_admin)
$$;

create or replace function challenge_create(p_player uuid, p_pin text, p_to uuid, p_message text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare err text; msg text := nullif(btrim(coalesce(p_message, '')), '');
begin
  err := _check_pin(p_player, p_pin);
  if err is not null then return _fail(err); end if;
  if not _league_player(p_player) then return _fail('Challenges are for league players.'); end if;
  if p_to is not null and (p_to = p_player or not _league_player(p_to)) then return _fail('Pick another league player, or leave it open to everyone.'); end if;
  if msg is not null and char_length(msg) > 140 then return _fail('Keep the message under 140 characters.'); end if;
  if (select count(*) from challenges where from_id = p_player and status in ('open', 'accepted')) >= 4 then
    return _fail('You already have 4 challenges going. Wait for one to be played or cancel one.');
  end if;
  if p_to is not null and exists (select 1 from challenges where from_id = p_player and to_id = p_to and status in ('open', 'accepted')) then
    return _fail('You already challenged them.');
  end if;
  insert into challenges (from_id, to_id, message) values (p_player, p_to, msg);
  return jsonb_build_object('ok', true);
end $$;

create or replace function challenge_respond(p_id uuid, p_player uuid, p_pin text, p_accept boolean) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare err text; c challenges%rowtype;
begin
  err := _check_pin(p_player, p_pin);
  if err is not null then return _fail(err); end if;
  select * into c from challenges where id = p_id for update;
  if not found then return _fail('That challenge is gone.'); end if;
  if c.status <> 'open' then return _fail('That challenge has already been answered.'); end if;
  if p_player = c.from_id then return _fail('You cannot answer your own challenge. Cancel it instead.'); end if;
  if not _league_player(p_player) then return _fail('Challenges are for league players.'); end if;
  if c.to_id is not null and c.to_id <> p_player then return _fail('This challenge is for someone else.'); end if;
  if c.to_id is null and not coalesce(p_accept, false) then return _fail('An open challenge just waits for someone to take it.'); end if;
  update challenges set status = case when p_accept then 'accepted' else 'declined' end,
         accepted_by = case when p_accept then p_player else null end, responded_at = now() where id = p_id;
  return jsonb_build_object('ok', true);
end $$;

create or replace function challenge_cancel(p_id uuid, p_player uuid, p_pin text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare err text;
begin
  err := _check_pin(p_player, p_pin);
  if err is not null then return _fail(err); end if;
  update challenges set status = 'cancelled', responded_at = now() where id = p_id and from_id = p_player and status in ('open', 'accepted');
  if not found then return _fail('You can only cancel your own challenge while it is open or accepted.'); end if;
  return jsonb_build_object('ok', true);
end $$;

-- Either player logs the result of an accepted challenge. It becomes a normal friendly (counts at once, never touches the league).
create or replace function challenge_complete(p_id uuid, p_player uuid, p_pin text, p_my_goals int, p_their_goals int) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare err text; c challenges%rowtype; opp uuid; fid uuid;
begin
  err := _check_pin(p_player, p_pin);
  if err is not null then return _fail(err); end if;
  select * into c from challenges where id = p_id for update;
  if not found then return _fail('That challenge is gone.'); end if;
  if c.status <> 'accepted' then return _fail('Only an accepted challenge can be played.'); end if;
  if p_player not in (c.from_id, c.accepted_by) then return _fail('Only the two players can log this.'); end if;
  if p_my_goals is null or p_their_goals is null or p_my_goals < 0 or p_their_goals < 0 or p_my_goals > 30 or p_their_goals > 30 then
    return _fail('Enter scores between 0 and 30.');
  end if;
  if (select count(*) from friendlies where home_id = p_player and created_at > now() - interval '1 day') >= 10 then
    return _fail('That is 10 friendlies in a day. Try again tomorrow, or ask the admin.');
  end if;
  opp := case when p_player = c.from_id then c.accepted_by else c.from_id end;
  insert into friendlies (home_id, away_id, home_goals, away_goals, status, confirmed_at)
  values (p_player, opp, p_my_goals, p_their_goals, 'confirmed', now()) returning id into fid;
  update challenges set status = 'played', friendly_id = fid, responded_at = now() where id = p_id;
  return jsonb_build_object('ok', true);
end $$;

create or replace function admin_delete_challenge(p_id uuid, p_admin_pin text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare err text;
begin
  err := _check_admin(p_admin_pin);
  if err is not null then return _fail(err); end if;
  delete from challenges where id = p_id;
  return jsonb_build_object('ok', true);
end $$;

grant execute on function post_comment(uuid, uuid, text, text), delete_comment(uuid, uuid, text), admin_delete_comment(uuid, text),
  challenge_create(uuid, text, uuid, text), challenge_respond(uuid, uuid, text, boolean), challenge_cancel(uuid, uuid, text),
  challenge_complete(uuid, uuid, text, int, int), admin_delete_challenge(uuid, text) to anon, authenticated;

alter publication supabase_realtime add table match_comments, challenges;


-- ======================================================================
-- From migrations/20261225_push.sql
-- ======================================================================
-- Web push notifications.
-- A player turns them on from the site (PIN-checked), which stores their phone's push address here. The database
-- then works out who to tell, and hands the messages to the `push-send` edge function, which signs and delivers them.
-- Nothing here is readable by the browser: the addresses are private, and the shared secret never leaves the database.
--
-- Messages go out for: a slot starting, a direct challenge (and its acceptance), banter on your match, and deadline reminders.
-- Every sender is wrapped so that a failed notification can never block the score, comment or challenge that caused it.

create table if not exists push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  player_id uuid not null references players on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  kinds text[] not null default '{slot,challenge,banter,deadline}',
  created_at timestamptz not null default now()
);
create index if not exists push_subscriptions_player on push_subscriptions (player_id);
alter table push_subscriptions enable row level security;
revoke all on push_subscriptions from anon, authenticated;

-- 'url' = the edge function address, 'secret' = the shared secret it checks. Set once by the admin of the project, never in code.
create table if not exists push_settings (key text primary key, value text not null);
alter table push_settings enable row level security;
revoke all on push_settings from anon, authenticated;

-- One row per reminder sent, so the hourly sweep never nags twice.
create table if not exists push_log (
  kind text not null, ref text not null, player_id uuid not null references players on delete cascade, sent_at timestamptz not null default now(),
  primary key (kind, ref, player_id)
);
alter table push_log enable row level security;
revoke all on push_log from anon, authenticated;

create or replace function push_subscribe(p_player uuid, p_pin text, p_endpoint text, p_p256dh text, p_auth text, p_kinds text[]) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare err text; ks text[];
begin
  err := _check_pin(p_player, p_pin);
  if err is not null then return _fail(err); end if;
  if not _league_player(p_player) then return _fail('Notifications are for league players.'); end if;
  if p_endpoint is null or p_endpoint !~ '^https://' or char_length(p_endpoint) > 1000 or coalesce(char_length(p_p256dh), 0) not between 20 and 200 or coalesce(char_length(p_auth), 0) not between 8 and 100 then
    return _fail('That device did not give a valid push address.');
  end if;
  ks := array(select distinct k from unnest(coalesce(p_kinds, '{}')) k where k in ('slot', 'challenge', 'banter', 'deadline'));
  insert into push_subscriptions (player_id, endpoint, p256dh, auth, kinds) values (p_player, p_endpoint, p_p256dh, p_auth, ks)
  on conflict (endpoint) do update set player_id = excluded.player_id, p256dh = excluded.p256dh, auth = excluded.auth, kinds = excluded.kinds;
  -- At most 5 devices per player: the oldest go first.
  delete from push_subscriptions where id in (select id from push_subscriptions where player_id = p_player order by created_at desc offset 5);
  return jsonb_build_object('ok', true);
end $$;

create or replace function push_unsubscribe(p_player uuid, p_pin text, p_endpoint text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare err text;
begin
  err := _check_pin(p_player, p_pin);
  if err is not null then return _fail(err); end if;
  delete from push_subscriptions where player_id = p_player and endpoint = p_endpoint;
  return jsonb_build_object('ok', true);
end $$;

-- Tells the browser nothing; only says whether this device is still registered, so the page can show the right button.
create or replace function push_status(p_player uuid, p_pin text, p_endpoint text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare err text; s push_subscriptions%rowtype;
begin
  err := _check_pin(p_player, p_pin);
  if err is not null then return _fail(err); end if;
  select * into s from push_subscriptions where player_id = p_player and endpoint = p_endpoint;
  return jsonb_build_object('ok', true, 'on', found, 'kinds', case when found then to_jsonb(s.kinds) else '[]'::jsonb end);
end $$;

-- Sends a list of messages [{player, kind, title, body, url}] to the edge function. Silent no-op until push_settings is filled in.
create or replace function _push(p_messages jsonb) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare u text; s text;
begin
  if p_messages is null or jsonb_array_length(p_messages) = 0 then return; end if;
  select value into u from push_settings where key = 'url';
  select value into s from push_settings where key = 'secret';
  if u is null or s is null then return; end if;
  perform net.http_post(url := u, headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-secret', s), body := jsonb_build_object('messages', p_messages));
exception when others then
  null;
end $$;

-- ------------------------------------------------------------------ slot starts
create or replace function _push_slot() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.started_at is not null and old.started_at is null then
    perform _push((
      select coalesce(jsonb_agg(jsonb_build_object('player', pl.id, 'kind', 'slot', 'title', 'Slot ' || new.slot_no || ' is up',
        'body', 'You play ' || (select string_agg(case when he.player_id = pl.id then ap.name else hp.name end, ' and ') from matches m
                 join entries he on he.id = m.home_entry_id join players hp on hp.id = he.player_id
                 join entries ae on ae.id = m.away_entry_id join players ap on ap.id = ae.player_id
                 where m.season_id = new.season_id and m.slot = new.slot_no and pl.id in (he.player_id, ae.player_id)) || '. Get it played.',
        'url', '/fixtures')), '[]'::jsonb)
      from players pl where not pl.is_admin and exists (select 1 from push_subscriptions s where s.player_id = pl.id and 'slot' = any(s.kinds))
        and exists (select 1 from matches m join entries he on he.id = m.home_entry_id join entries ae on ae.id = m.away_entry_id
                    where m.season_id = new.season_id and m.slot = new.slot_no and pl.id in (he.player_id, ae.player_id))));
  end if;
  return null;
exception when others then
  return null;
end $$;
drop trigger if exists push_slot on slots;
create trigger push_slot after update on slots for each row execute function _push_slot();

-- ------------------------------------------------------------------ challenges
create or replace function _push_challenge() returns trigger
language plpgsql security definer set search_path = public as $$
declare who text;
begin
  if tg_op = 'INSERT' and new.to_id is not null then
    select name into who from players where id = new.from_id;
    perform _push(jsonb_build_array(jsonb_build_object('player', new.to_id, 'kind', 'challenge', 'title', who || ' challenged you',
      'body', coalesce('"' || new.message || '"', 'Accept or decline on the Challenges page.'), 'url', '/challenges')));
  elsif tg_op = 'UPDATE' and new.status = 'accepted' and old.status = 'open' then
    select name into who from players where id = new.accepted_by;
    perform _push(jsonb_build_array(jsonb_build_object('player', new.from_id, 'kind', 'challenge', 'title', who || ' accepted your challenge',
      'body', 'Go and play it, then log the score.', 'url', '/challenges')));
  end if;
  return null;
exception when others then
  return null;
end $$;
drop trigger if exists push_challenge on challenges;
create trigger push_challenge after insert or update on challenges for each row execute function _push_challenge();

-- ------------------------------------------------------------------ banter on your match
create or replace function _push_comment() returns trigger
language plpgsql security definer set search_path = public as $$
declare who text; label text;
begin
  select name into who from players where id = new.player_id;
  select hp.name || ' v ' || ap.name into label from matches m
    join entries he on he.id = m.home_entry_id join players hp on hp.id = he.player_id
    join entries ae on ae.id = m.away_entry_id join players ap on ap.id = ae.player_id where m.id = new.match_id;
  perform _push((
    select coalesce(jsonb_agg(jsonb_build_object('player', e.player_id, 'kind', 'banter', 'title', who || ' on ' || label, 'body', left(new.body, 120), 'url', '/match/' || new.match_id)), '[]'::jsonb)
    from matches m join entries e on e.id in (m.home_entry_id, m.away_entry_id) where m.id = new.match_id and e.player_id <> new.player_id));
  return null;
exception when others then
  return null;
end $$;
drop trigger if exists push_comment on match_comments;
create trigger push_comment after insert on match_comments for each row execute function _push_comment();

-- ------------------------------------------------------------------ deadline reminders (run hourly by pg_cron)
-- Two nudges per slot: about a day before, and about three hours before. Only for players who still owe a game.
create or replace function push_deadline_sweep() returns void
language plpgsql security definer set search_path = public as $$
declare w record; part jsonb; msgs jsonb := '[]'::jsonb;
begin
  for w in
    select s.slot_no, s.season_id, s.deadline,
           case when s.deadline <= now() + interval '3 hours' then 'd3' else 'd24' end as win
    from slots s
    where s.deadline > now() and s.deadline <= now() + interval '24 hours'
  loop
    part := coalesce((
      select jsonb_agg(jsonb_build_object('player', pl.id, 'kind', 'deadline',
        'title', case when w.win = 'd3' then 'Slot ' || w.slot_no || ' deadline in a few hours' else 'Slot ' || w.slot_no || ' deadline tomorrow' end,
        'body', 'You still owe ' || (select string_agg(case when he.player_id = pl.id then ap.name else hp.name end, ' and ') from matches m
                  join entries he on he.id = m.home_entry_id join players hp on hp.id = he.player_id
                  join entries ae on ae.id = m.away_entry_id join players ap on ap.id = ae.player_id
                  where m.season_id = w.season_id and m.slot = w.slot_no and m.status <> 'final' and pl.id in (he.player_id, ae.player_id)) || '. Play it or it goes down as a 3-0 forfeit.',
        'url', '/submit'))
      from players pl
      where not pl.is_admin
        and exists (select 1 from push_subscriptions s2 where s2.player_id = pl.id and 'deadline' = any(s2.kinds))
        and exists (select 1 from matches m join entries he on he.id = m.home_entry_id join entries ae on ae.id = m.away_entry_id
                    where m.season_id = w.season_id and m.slot = w.slot_no and m.status <> 'final' and pl.id in (he.player_id, ae.player_id))
        and not exists (select 1 from push_log l where l.kind = w.win and l.ref = w.season_id || ':' || w.slot_no and l.player_id = pl.id)
    ), '[]'::jsonb);
    insert into push_log (kind, ref, player_id)
      select w.win, w.season_id || ':' || w.slot_no, (x ->> 'player')::uuid from jsonb_array_elements(part) x
      on conflict do nothing;
    msgs := msgs || part;
  end loop;
  perform _push(msgs);
exception when others then
  null;
end $$;
-- The hourly timer is switched on separately (needs the pg_cron extension):
--   select cron.schedule('push-deadlines', '0 * * * *', 'select push_deadline_sweep()');

grant execute on function push_subscribe(uuid, text, text, text, text, text[]), push_unsubscribe(uuid, text, text), push_status(uuid, text, text) to anon, authenticated;

-- Internal functions: only the database itself may call them (otherwise anyone could send pushes through _push).
revoke execute on function _push(jsonb), push_deadline_sweep(), _push_slot(), _push_challenge(), _push_comment() from public, anon, authenticated;

-- The edge function reads its settings and the device list with the service role, so that role needs explicit access.
grant select on push_settings to service_role;
grant select, delete on push_subscriptions to service_role;

-- The yearly recap: which calendar years the admin has released to players.
create or replace function admin_set_year_release(p_years text, p_admin_pin text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare err text; j jsonb; y jsonb;
begin
  err := _check_admin(p_admin_pin);
  if err is not null then return _fail(err); end if;
  begin j := p_years::jsonb; exception when others then return _fail('That is not a valid list of years.'); end;
  if jsonb_typeof(j) <> 'array' or jsonb_array_length(j) > 30 then return _fail('That is not a valid list of years.'); end if;
  for y in select * from jsonb_array_elements(j) loop
    if jsonb_typeof(y) <> 'number' or (y #>> '{}') !~ '^[0-9]{4}$' or (y #>> '{}')::int not between 2000 and 2100 then return _fail('That is not a valid list of years.'); end if;
  end loop;
  insert into app_config values ('year_recap_released', p_years) on conflict (key) do update set value = excluded.value;
  return jsonb_build_object('ok', true);
end $$;
grant execute on function admin_set_year_release(text, text) to anon, authenticated;

-- The live draw: the steps revealed so far, shown to players while the admin runs a draw.
create or replace function admin_set_live_draw(p_draw text, p_admin_pin text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare err text; j jsonb;
begin
  err := _check_admin(p_admin_pin);
  if err is not null then return _fail(err); end if;
  if p_draw is null or length(trim(p_draw)) = 0 then
    delete from app_config where key = 'live_draw';
    return jsonb_build_object('ok', true);
  end if;
  if length(p_draw) > 20000 then return _fail('That draw is too big.'); end if;
  begin j := p_draw::jsonb; exception when others then return _fail('That is not a valid draw.'); end;
  if jsonb_typeof(j) <> 'object' or jsonb_typeof(j->'shown') is distinct from 'array' then return _fail('That is not a valid draw.'); end if;
  insert into app_config values ('live_draw', p_draw) on conflict (key) do update set value = excluded.value;
  return jsonb_build_object('ok', true);
end $$;
grant execute on function admin_set_live_draw(text, text) to anon, authenticated;
