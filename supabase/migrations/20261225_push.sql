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
