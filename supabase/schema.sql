-- Overnight League schema. Run once in the Supabase SQL editor, then run seed.sql.
-- Safe to re-run on an empty project; it is NOT a migration for a live database.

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
