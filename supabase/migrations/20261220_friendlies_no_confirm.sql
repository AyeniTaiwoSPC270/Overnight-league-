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
