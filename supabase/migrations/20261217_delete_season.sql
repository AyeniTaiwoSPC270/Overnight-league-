-- Delete a season that has NOT been finished (a mistaken or abandoned one). Finished seasons are history
-- (awards, recaps, all-time stats) and are refused, so they can never be removed from the site.
-- Entries, slots, matches, submissions, predictions, title picks, odds and bets all cascade from the season row.
-- The WHERE is required: Supabase's pg_safeupdate rejects an unqualified delete.
create or replace function delete_season(p_season uuid, p_admin_pin text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare err text; st text;
begin
  err := _check_admin(p_admin_pin);
  if err is not null then return _fail(err); end if;
  select status into st from seasons where id = p_season;
  if st is null then return _fail('Season not found'); end if;
  if st = 'finished' then return _fail('A finished season is part of the league history and cannot be deleted.'); end if;
  delete from seasons where id = p_season;
  return jsonb_build_object('ok', true);
end $$;

grant execute on function delete_season(uuid, text) to anon, authenticated;
