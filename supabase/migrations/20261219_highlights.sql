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
