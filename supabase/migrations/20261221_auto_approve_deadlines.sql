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
