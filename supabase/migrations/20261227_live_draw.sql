-- The live draw. While the admin runs a draw, the steps revealed so far sit in one config row, key 'live_draw', so
-- players can watch on their phones. Everyone can read app_config; only the admin can write it, through this
-- function. An empty text clears it. Only revealed steps are ever stored, so nothing is spoiled.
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
