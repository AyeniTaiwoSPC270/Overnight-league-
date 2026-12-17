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
