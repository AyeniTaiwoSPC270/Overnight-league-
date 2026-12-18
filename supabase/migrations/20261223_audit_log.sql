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
