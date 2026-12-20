-- The yearly recap. The admin chooses which calendar years are released to players; the list is one JSON array of
-- years in app_config, key 'year_recap_released'. Everyone can read it (app_config is public-read); only the admin
-- can change it, through this function. The recap itself is worked out by the site from the results.
create or replace function admin_set_year_release(p_years text, p_admin_pin text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare err text; j jsonb; y jsonb;
begin
  err := _check_admin(p_admin_pin);
  if err is not null then return _fail(err); end if;
  begin j := p_years::jsonb; exception when others then return _fail('That is not a valid list of years.'); end;
  if jsonb_typeof(j) <> 'array' or jsonb_array_length(j) > 30 then return _fail('That is not a valid list of years.'); end if;
  for y in select * from jsonb_array_elements(j) loop
    if jsonb_typeof(y) <> 'number' or (y #>> '{}') !~ '^[0-9]{4}$' or (y #>> '{}')::int not between 2000 and 2100 then return _fail('That is not a valid list of years.'); end if;
  end loop;
  insert into app_config values ('year_recap_released', p_years) on conflict (key) do update set value = excluded.value;
  return jsonb_build_object('ok', true);
end $$;
grant execute on function admin_set_year_release(text, text) to anon, authenticated;
