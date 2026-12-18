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
