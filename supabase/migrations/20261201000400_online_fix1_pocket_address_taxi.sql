-- Motoropolis Online - owner test fixes (branch wip-online-fix1), after the S1 economy (000100-000103) and items (000200-000202):
--  1. Pocket: 10 slots (was 4). The car trunk stays 6. items_cap() and my_items() are redefined with the new size
--     (same bodies as 000200 otherwise).
--  2. Every Online player has a real address in the city: player_homes.addr_kind + addr_no, kept by a BEFORE trigger
--     whenever the home row is written (new player, move, eviction):
--       flat  = a flat in the Maple Grove apartment blocks 4-6 (blocks 1-3 are the channel residents' flats), 64 per
--               block: addr_no 0.. -> block 4 + addr_no / 64, then face (S, E, N, W) = (addr_no % 64) / 16, floor 1-4
--               and one of 4 doors on that face (src/online/gps.js mkDoor turns it into a door in the city)
--       house = a Maple Grove house plot (the suburb houses, which no channel resident lives in): addr_no 0.. = plot
--     Starter room, studio, flats and the penthouse are flats; 'house' and 'villa' are houses. Moving between two homes
--     of the same kind keeps the address. The number is deterministic (it starts from a hash of the player id and takes
--     the first free number from there) and unique per kind (unique index + an advisory lock). The pools are
--     econ_config addr_flat_pool / addr_house_pool; when a pool is full the next free number above it is used and the
--     page shares a door (it still opens the player's own home).
--  3. Taxi home (money sink): taxi_home(route metres, door x, door z) = taxi_base + taxi_per_100m per started 100 m of
--     the route, the route clamped to 0..taxi_max_m; ledger kind 'taxi' (added to the kind CHECK as a union, like the
--     other branches), the fare goes to the city treasury, and the player's saved position becomes the home door.
--     The route length comes from the page (A* on the road graph); a client that lies about it can only lower the
--     fare to the 5 TC minimum, and it never moves money towards the player.

-- ------------------------------------------------------------------------------------------------ 1. pocket 10
create or replace function public.items_cap(uid uuid, p_loc text, p_car uuid) returns int
language plpgsql stable security definer set search_path = '' as $$
declare s public.player_storage;
begin
  select * into s from public.player_storage where user_id = uid;
  return case p_loc
    when 'pocket' then 10
    when 'fridge' then coalesce(s.fridge, 0)
    when 'garage' then case when coalesce(s.garage, 0) > 0 then s.garage + s.garage_bonus else 0 end
    when 'wardrobe' then coalesce(s.wardrobe, 0)
    when 'trunk' then case when exists (select 1 from public.player_cars c where c.id = p_car and c.owner = uid) then 6 else 0 end
    else 0 end;
end $$;

create or replace function public.my_items() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := public.items_me(); s public.player_storage;
begin
  select * into s from public.player_storage where user_id = uid;
  return jsonb_build_object(
    'needs', public.needs_json(uid),
    'balance', (select balance from public.wallets where user_id = uid),
    'storage', jsonb_build_object('pocket', 10, 'fridge', s.fridge, 'garage', case when s.garage > 0 then s.garage + s.garage_bonus else 0 end,
      'wardrobe', s.wardrobe, 'trunk', 6, 'shelves', s.garage_bonus / 10),
    'items', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'item_id', i.item_id, 'qty', i.qty, 'uses', i.uses,
      'location', i.location, 'car_id', i.car_id, 'condition', i.condition, 'size', i.size) order by i.location, i.created_at)
      from public.items i where i.owner = uid), '[]'::jsonb),
    'cars', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'glb', c.glb,
      'rim', coalesce((select cs.rim from public.item_car_specs cs where cs.glb = c.glb), 17),
      'usage', (select jsonb_build_object('km', u.km, 'runs', u.runs, 'oil_km_left', u.oil_km_left) from public.car_usage u where u.car_id = c.id),
      'parts', coalesce((select jsonb_object_agg(p.slot, p.item) from public.car_parts p where p.car_id = c.id), '{}'::jsonb)) order by c.created_at)
      from public.player_cars c where c.owner = uid), '[]'::jsonb));
end $$;

-- ------------------------------------------------------------------------------------------------ settings
insert into public.econ_config (key, value, note) values
  ('addr_flat_pool',  192, 'Online players'' flats: Maple Grove apartment blocks 4-6, 64 flats each (4 faces x 4 doors x 4 floors; blocks 1-3 = channel residents)'),
  ('addr_house_pool', 119, 'Online players'' houses (House, Villa): the 119 Maple Grove house plots'),
  ('taxi_base',       5,   'Taxi home: fixed fare in TC'),
  ('taxi_per_100m',   0.5, 'Taxi home: TC per started 100 m (328 ft) of the route'),
  ('taxi_max_m',      3000,'Taxi home: longest route charged, in metres')
on conflict (key) do nothing;

-- ------------------------------------------------------------------------------------------------ 2. address
alter table public.player_homes add column if not exists addr_kind text check (addr_kind is null or addr_kind in ('flat','house'));
alter table public.player_homes add column if not exists addr_no int check (addr_no is null or addr_no >= 0);
create unique index if not exists player_homes_addr_uq on public.player_homes (addr_kind, addr_no) where addr_kind is not null;

create or replace function public.home_addr_kind(p_code text) returns text
language sql immutable set search_path = '' as $$
  select case when p_code in ('house','villa') then 'house' else 'flat' end
$$;

-- the first free number of a kind for a player: from hash(player) mod pool, wrapping round; beyond the pool when it is full
create or replace function public.home_addr_pick(p_uid uuid, p_kind text) returns int
language plpgsql security definer set search_path = '' as $$
declare
  pool int := greatest(1, coalesce(public.econ_num(case p_kind when 'house' then 'addr_house_pool' else 'addr_flat_pool' end), 1)::int);
  h int := (('x' || substr(md5(p_uid::text), 1, 7))::bit(28)::int);
  n int;
  i int;
begin
  perform pg_advisory_xact_lock(hashtext('player_homes.addr:' || p_kind));
  for i in 0 .. pool - 1 loop
    n := (h + i) % pool;
    if not exists (select 1 from public.player_homes where addr_kind = p_kind and addr_no = n and user_id <> p_uid) then return n; end if;
  end loop;
  n := pool;
  while exists (select 1 from public.player_homes where addr_kind = p_kind and addr_no = n and user_id <> p_uid) loop n := n + 1; end loop;
  return n;
end $$;

create or replace function public.player_homes_addr() returns trigger
language plpgsql security definer set search_path = '' as $$
declare k text := public.home_addr_kind(new.house_code);
begin
  if tg_op = 'UPDATE' and old.addr_kind = k and old.addr_no is not null and new.addr_kind is not distinct from old.addr_kind
     and new.addr_no is not distinct from old.addr_no then
    return new;   -- same kind of home: keep the address
  end if;
  if new.addr_kind is distinct from k or new.addr_no is null then
    new.addr_kind := k;
    new.addr_no := public.home_addr_pick(new.user_id, k);
  end if;
  return new;
end $$;
drop trigger if exists player_homes_addr on public.player_homes;
create trigger player_homes_addr before insert or update on public.player_homes
  for each row execute function public.player_homes_addr();

-- existing players: the trigger fills the address
update public.player_homes set addr_no = null where addr_kind is null;

-- ------------------------------------------------------------------------------------------------ 3. taxi home
do $$
declare
  r record;
  kinds text[] := array['salary','signup','adjust','purchase'];
  want text[] := array['taxi'];
  lst text;
begin
  for r in select c.conname, pg_get_constraintdef(c.oid) as def from pg_constraint c
           where c.conrelid = 'public.ledger'::regclass and c.contype = 'c' and pg_get_constraintdef(c.oid) ~ '\mkind\M' loop
    kinds := kinds || array(select m[1] from regexp_matches(r.def, '''([a-z_]+)''', 'g') as m);
    execute format('alter table public.ledger drop constraint %I', r.conname);
  end loop;
  select string_agg(quote_literal(k), ',' order by k) into lst from (select distinct unnest(kinds || want) as k) q;
  execute 'alter table public.ledger add constraint ledger_kind_check check (kind in (' || lst || '))';
end $$;

create or replace function public.taxi_fare(p_metres real) returns int
language sql stable security definer set search_path = '' as $$
  select (public.econ_num('taxi_base') + public.econ_num('taxi_per_100m')
          * ceil(least(public.econ_num('taxi_max_m'), greatest(0, coalesce(nullif(p_metres, 'NaN'::real), 0)))::numeric / 100))::int
$$;

create or replace function public.taxi_home(p_metres real, p_x real, p_z real) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  bal bigint;
  fare int;
  ph public.player_homes;
begin
  if uid is null then raise exception 'not signed in'; end if;
  select balance into bal from public.wallets where user_id = uid for update;
  if not found then raise exception 'no wallet'; end if;
  select * into ph from public.player_homes where user_id = uid;
  if not found then raise exception 'You have no home yet.'; end if;
  if p_x is null or p_z is null or p_x = 'NaN'::real or p_z = 'NaN'::real or abs(p_x) > 1e5 or abs(p_z) > 1e5 then
    raise exception 'Bad address.';
  end if;
  fare := public.taxi_fare(p_metres);
  if bal < fare then raise exception 'Not enough TC: the taxi costs % TC, you have % TC.', fare, bal; end if;
  insert into public.ledger (user_id, amount, kind, ref) values (uid, -fare, 'taxi', 'taxi:home:' || round(greatest(0, coalesce(p_metres, 0)))::int || 'm');
  insert into public.city_treasury (amount, kind, ref) values (fare, 'taxi', 'home');
  insert into public.player_state as ps (user_id, x, z, yaw, place, updated_at)
  values (uid, least(1250::real, greatest(-560::real, p_x)), least(700::real, greatest(-700::real, p_z)), 0, null, now())
  on conflict (user_id) do update set x = excluded.x, z = excluded.z, place = null, updated_at = now();
  select balance into bal from public.wallets where user_id = uid;
  return jsonb_build_object('fare', fare, 'balance', bal);
end $$;

-- ------------------------------------------------------------------------------------------------ grants
revoke all on function public.home_addr_kind(text), public.home_addr_pick(uuid, text), public.player_homes_addr(),
  public.taxi_fare(real) from public, anon, authenticated;
revoke all on function public.taxi_home(real, real, real) from public, anon;
grant execute on function public.taxi_home(real, real, real) to authenticated;
