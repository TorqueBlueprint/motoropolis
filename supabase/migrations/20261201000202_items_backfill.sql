-- Motoropolis Online - items phase 1: players who signed up before the items migrations get the same start as new
-- players (storage row, Food/Drink 100, starter pack: 1 sandwich + 2 water bottles in the pocket). Safe to re-run:
-- items_starter() skips anyone who already got the starter grant.
-- (storage sized from their home via public.home_sync_storage when wip-econ is installed; see items_starter)
do $$
declare r record;
begin
  for r in select id from public.profiles loop
    perform public.items_starter(r.id);
  end loop;
end $$;
