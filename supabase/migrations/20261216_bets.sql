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
