-- The cup (an event between seasons). The whole list of cups is one JSON row in app_config, key 'cups'.
-- Everyone can read it (app_config is public-read); only the admin can change it, through this function.
-- The site works out the bracket, the group tables and the champion from the scores, so nothing else is stored.
create or replace function admin_set_cups(p_cups text, p_admin_pin text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare err text; j jsonb;
begin
  err := _check_admin(p_admin_pin);
  if err is not null then return _fail(err); end if;
  begin j := p_cups::jsonb; exception when others then return _fail('That is not valid cup data.'); end;
  if jsonb_typeof(j) <> 'array' or jsonb_array_length(j) > 50 or length(p_cups) > 200000 then return _fail('That is not valid cup data.'); end if;
  insert into app_config values ('cups', p_cups) on conflict (key) do update set value = excluded.value;
  return jsonb_build_object('ok', true);
end $$;
grant execute on function admin_set_cups(text, text) to anon, authenticated;
