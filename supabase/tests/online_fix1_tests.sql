-- Local checks for 20261201000400_online_fix1_pocket_address_taxi.sql (run after every migration, see docs/ONLINE_SETUP.md).
-- Uses the two players of the econ test setup (11111111-..., 22222222-...) and adds more. Prints ok: lines, raises on failure.
\set ON_ERROR_STOP 1
do $$
declare a record; b record; n int; r jsonb; bal bigint; u uuid;
begin
  -- every profile has a flat address after the backfill / insert trigger
  select count(*) into n from public.player_homes where addr_kind is null or addr_no is null;
  if n > 0 then raise exception 'FAIL: % homes without an address', n; end if;
  -- 40 more players: all unique, all flats inside the pool
  for i in 1 .. 40 loop
    u := gen_random_uuid();
    insert into auth.users (id) values (u);
    insert into public.profiles (id) values (u) on conflict do nothing;
    perform public.home_give_starter(u);
  end loop;
  select count(*) into n from (select addr_kind, addr_no from public.player_homes group by 1, 2 having count(*) > 1) d;
  if n > 0 then raise exception 'FAIL: duplicate addresses'; end if;
  select count(*) into n from public.player_homes where addr_kind <> 'flat' or addr_no >= 192;
  if n > 0 then raise exception 'FAIL: starter homes must be flats in the pool'; end if;
  raise notice 'ok: % players, unique flat addresses', (select count(*) from public.player_homes);
  -- deterministic: the same player gets the same number back after moving away and back (pool not crowded)
  select * into a from public.player_homes where user_id = '11111111-1111-4111-8111-111111111111';
  perform public.home_set('11111111-1111-4111-8111-111111111111', 'house', 'own', 0, 60000, null);
  select * into b from public.player_homes where user_id = '11111111-1111-4111-8111-111111111111';
  if b.addr_kind <> 'house' or b.addr_no is null then raise exception 'FAIL: house address %', b; end if;
  perform public.home_set('11111111-1111-4111-8111-111111111111', 'villa', 'own', 0, 150000, null);
  select * into a from public.player_homes where user_id = '11111111-1111-4111-8111-111111111111';
  if a.addr_no <> b.addr_no or a.addr_kind <> 'house' then raise exception 'FAIL: house -> villa must keep the plot'; end if;
  perform public.home_set('11111111-1111-4111-8111-111111111111', 'studio', 'rent', 140, 0, null);
  select * into b from public.player_homes where user_id = '11111111-1111-4111-8111-111111111111';
  if b.addr_kind <> 'flat' then raise exception 'FAIL: back to a flat'; end if;
  perform public.home_set('11111111-1111-4111-8111-111111111111', 'flat2', 'rent', 420, 0, null);
  select * into a from public.player_homes where user_id = '11111111-1111-4111-8111-111111111111';
  if a.addr_no <> b.addr_no then raise exception 'FAIL: studio -> flat2 must keep the flat'; end if;
  raise notice 'ok: addresses follow the kind of home and stay put within a kind';
  -- pool full: overflow numbers stay unique
  update public.econ_config set value = 10 where key = 'addr_flat_pool';
  for i in 1 .. 3 loop u := gen_random_uuid(); insert into auth.users (id) values (u); insert into public.profiles (id) values (u) on conflict do nothing; perform public.home_give_starter(u); end loop;
  select count(*) into n from (select addr_kind, addr_no from public.player_homes group by 1, 2 having count(*) > 1) d;
  if n > 0 then raise exception 'FAIL: duplicate addresses on overflow'; end if;
  update public.econ_config set value = 192 where key = 'addr_flat_pool';
  raise notice 'ok: overflow beyond the pool stays unique';
  -- pocket 10
  if public.items_cap('22222222-2222-4222-8222-222222222222', 'pocket', null) <> 10 then raise exception 'FAIL: pocket cap'; end if;
  perform set_config('test.uid', '22222222-2222-4222-8222-222222222222', true);
  r := public.my_items();
  if (r->'storage'->>'pocket')::int <> 10 or (r->'storage'->>'trunk')::int <> 6 then raise exception 'FAIL: my_items storage %', r->'storage'; end if;
  raise notice 'ok: pocket 10, trunk 6';
  -- taxi: fares and the ledger
  if public.taxi_fare(0) <> 5 or public.taxi_fare(100) <> 6 or public.taxi_fare(101) <> 6 or public.taxi_fare(250) <> 7
     or public.taxi_fare(1000) <> 10 or public.taxi_fare(99999) <> 20 or public.taxi_fare(-50) <> 5 or public.taxi_fare(null) <> 5 then
    raise exception 'FAIL: taxi fares % % % %', public.taxi_fare(0), public.taxi_fare(250), public.taxi_fare(1000), public.taxi_fare(99999);
  end if;
  insert into public.ledger (user_id, amount, kind, ref) values ('22222222-2222-4222-8222-222222222222', 30, 'adjust', 'test');
  select balance into bal from public.wallets where user_id = '22222222-2222-4222-8222-222222222222';
  r := public.taxi_home(1000, 120.5, -40.25);
  if (r->>'fare')::int <> 10 or (r->>'balance')::bigint <> bal - 10 then raise exception 'FAIL: taxi %', r; end if;
  if not exists (select 1 from public.ledger where user_id = '22222222-2222-4222-8222-222222222222' and kind = 'taxi' and amount = -10) then raise exception 'FAIL: taxi ledger'; end if;
  if not exists (select 1 from public.player_state where user_id = '22222222-2222-4222-8222-222222222222' and abs(x - 120.5) < .01 and place is null) then raise exception 'FAIL: taxi position'; end if;
  if (select balance from public.wallets where user_id = '22222222-2222-4222-8222-222222222222') <> (select sum(amount) from public.ledger where user_id = '22222222-2222-4222-8222-222222222222') then
    raise exception 'FAIL: wallet invariant';
  end if;
  select balance into bal from public.wallets where user_id = '22222222-2222-4222-8222-222222222222';
  insert into public.ledger (user_id, amount, kind, ref) values ('22222222-2222-4222-8222-222222222222', 3 - bal, 'adjust', 'test');
  n := 0;
  begin
    perform public.taxi_home(3000, 0, 0);
  exception when others then
    if sqlerrm not like 'Not enough TC%' then raise; end if;
    n := 1;
  end;
  if n <> 1 then raise exception 'FAIL: taxi without money'; end if;
  raise notice 'ok: taxi fare % TC for 1 km, ledger kind taxi, position = home door', (r->>'fare');
  raise notice 'ALL FIX1 TESTS PASSED';
end $$;
