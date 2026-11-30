-- Motoropolis Online - Season 1 economy (2/4): owned cars, the NPC used lot, buy_car / sell_car.
-- New cars: the S1 price, any day. Used cars: the NPC used lot, the same daily stock for everyone (price x condition:
-- Concours 1.15, Good 1.0, Fair 0.8, Rough 0.65). Every purchase pays registration + plates (3%, min 40 TC) to the
-- city treasury. Selling = the NPC dealer buys the car back at its fair used value (approved):
--   value = price paid x value factor x 0.70
--   value factor: modern cars bought new lose 15% on first resale, then 1% per 1,000 km / 620 mi, floor 45%;
--                 classics (cls 'classic') keep their value except 0.5% per 1,000 km / 620 mi, floor 70%.
-- A car needs a garage slot at the player's home (no street parking). No loans: the wallet check (balance >= 0)
-- still aborts any purchase the player cannot pay.
--
-- player_cars is shared with wip-items (migrations 000200+), which creates a minimal (id uuid, owner, glb, created_at)
-- table if it runs first. So: create if missing with the same key, then add the economy columns if missing.

create table if not exists public.player_cars (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null references public.profiles(id) on delete cascade,
  glb text not null,
  created_at timestamptz not null default now()
);
alter table public.player_cars add column if not exists colour text check (colour is null or colour ~ '^#[0-9a-f]{6}$');   -- null = factory paint
alter table public.player_cars add column if not exists condition text not null default 'Good' check (condition in ('New','Concours','Good','Fair','Rough'));
alter table public.player_cars add column if not exists km real not null default 0 check (km >= 0);           -- kilometres driven in game
alter table public.player_cars add column if not exists price_paid int not null default 0 check (price_paid >= 0);   -- car price, without registration
alter table public.player_cars add column if not exists fee_paid int not null default 0 check (fee_paid >= 0);       -- registration + plates
alter table public.player_cars add column if not exists bought_at timestamptz not null default now();
do $$
begin
  if not exists (select 1 from pg_constraint where conrelid = 'public.player_cars'::regclass and conname = 'player_cars_glb_catalog_fk') then
    alter table public.player_cars add constraint player_cars_glb_catalog_fk foreign key (glb) references public.car_catalog(glb);
  end if;
end $$;
create index if not exists player_cars_owner_idx on public.player_cars (owner);
alter table public.player_cars enable row level security;
drop policy if exists player_cars_select_own on public.player_cars;
create policy player_cars_select_own on public.player_cars for select to authenticated using (owner = (select auth.uid()));
revoke all on public.player_cars from anon, authenticated;
grant select on public.player_cars to authenticated;

-- the paint colours a player can pick (src/data/cars/colors.json, the city's traffic palette)
create or replace function public.car_palette() returns text[]
language sql immutable set search_path = '' as $$
  select array['#d93a2f','#2f6fd9','#f2f2ee','#22252b','#9aa3ad','#e8b931','#2e8b57','#7a3fb0','#e8742a','#5a6b7d','#b5272d','#3fa7c4','#c9c3b5']
$$;

create or replace function public.car_condition_mult(p_condition text) returns numeric
language sql immutable set search_path = '' as $$
  select case p_condition when 'New' then 1.0 when 'Concours' then 1.15 when 'Good' then 1.0 when 'Fair' then 0.8 when 'Rough' then 0.65 end
$$;

-- the NPC used lot of a Lisbon day: each used model shows up in some conditions (about 40% of the pairs), the
-- same for everyone, stock is not limited. The two cheapest models are always there in Rough condition, so a
-- day-1 player always has a first car to save for.
create or replace function public.used_lot(p_day date default null)
returns table (glb text, name text, condition text, price int, ref_price int, paintable boolean, cls text)
language sql stable security definer set search_path = '' as $$
  with d as (select coalesce(p_day, (now() at time zone 'Europe/Lisbon')::date) as day)
  select c.glb, c.name, k.cond, round(c.price * public.car_condition_mult(k.cond))::int, c.price, c.paintable, c.cls
  from public.car_catalog c
  cross join (values ('Concours', 1), ('Good', 2), ('Fair', 3), ('Rough', 4)) as k(cond, o)
  cross join d
  where c.sale = 'used'
    and ((('x' || substr(md5(d.day::text || ':' || c.glb || ':' || k.cond), 1, 8))::bit(32)::int & 2147483647) % 100 < 40
         or (c.glb in ('miata', 'sedan98') and k.cond = 'Rough'))
  order by 4, k.o
$$;

-- what the dealer pays for one car right now
create or replace function public.car_buyback(p_car public.player_cars) returns int
language plpgsql stable security definer set search_path = '' as $$
declare
  c public.car_catalog;
  f numeric;
begin
  select * into c from public.car_catalog where glb = p_car.glb;
  if c.cls = 'classic' then
    f := greatest(public.econ_num('floor_classic'), 1 - public.econ_num('per_1000km_classic') * p_car.km / 1000.0);
  else
    f := (case when p_car.condition = 'New' then 1 - public.econ_num('first_resale_drop') else 1 end)
         - public.econ_num('per_1000km_modern') * p_car.km / 1000.0;
    f := greatest(public.econ_num('floor_modern'), f);
  end if;
  return greatest(1, floor(p_car.price_paid * f * public.econ_num('npc_buyback')))::int;
end $$;

-- how many cars this player may own = the garage slots of their home (plpgsql: player_homes is in the next file)
create or replace function public.car_limit(p_uid uuid) returns int
language plpgsql stable security definer set search_path = '' as $$
begin
  return coalesce((select h.garage_slots from public.player_homes ph join public.house_catalog h on h.code = ph.house_code
                   where ph.user_id = p_uid), 0);
end $$;

-- the dealer buys back every car above p_keep (most recently bought first) and pays the player; used when a player is
-- moved to a smaller home they did not choose (eviction to the starter room). Returns how many cars were sold.
create or replace function public.cars_force_sell(p_uid uuid, p_keep int) returns int
language plpgsql security definer set search_path = '' as $$
declare
  pc public.player_cars;
  v int;
  n int := 0;
  sold jsonb := '[]'::jsonb;
begin
  for pc in select * from public.player_cars where owner = p_uid order by bought_at desc, id offset greatest(0, p_keep) loop
    v := public.car_buyback(pc);
    delete from public.player_cars where id = pc.id;
    insert into public.ledger (user_id, amount, kind, ref) values (p_uid, v, 'car_sale', 'car:' || pc.id || ':' || pc.glb);
    sold := sold || jsonb_build_object('glb', pc.glb, 'amount', v);
    n := n + 1;
  end loop;
  if n > 0 then insert into public.econ_events (user_id, kind, detail) values (p_uid, 'cars_sold', jsonb_build_object('cars', sold)); end if;
  return n;
end $$;

-- the signed-in player's cars with the dealer's offer for each
create or replace function public.my_cars()
returns table (id uuid, glb text, name text, colour text, condition text, km real, price_paid int, fee_paid int,
               bought_at timestamptz, sell_value int)
language sql stable security definer set search_path = '' as $$
  select pc.id, pc.glb, c.name, pc.colour, pc.condition, pc.km, pc.price_paid, pc.fee_paid, pc.bought_at, public.car_buyback(pc)
  from public.player_cars pc join public.car_catalog c on c.glb = pc.glb
  where pc.owner = auth.uid()
  order by pc.bought_at
$$;

create or replace function public.buy_car(p_glb text, p_condition text default 'New', p_colour text default null)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  today date := (now() at time zone 'Europe/Lisbon')::date;
  c public.car_catalog;
  bal bigint;
  cond text := coalesce(nullif(p_condition, ''), 'New');
  col text := lower(nullif(p_colour, ''));
  price int;
  fee int;
  n int;
  lim int;
  car_id uuid;
begin
  if uid is null then raise exception 'not signed in'; end if;
  select balance into bal from public.wallets where user_id = uid for update;   -- one money action at a time per player
  if not found then raise exception 'no wallet'; end if;
  select * into c from public.car_catalog where glb = p_glb;
  if not found then raise exception 'unknown car'; end if;
  if c.sale = 'none' then raise exception 'this car is not for sale'; end if;
  if c.sale = 'auction' then raise exception 'this car is sold only at the city auctions (later this season)'; end if;
  if c.sale = 'new' then
    if cond <> 'New' then raise exception 'this model is sold new only'; end if;
    price := c.price;
  else
    if cond = 'New' then raise exception 'this model is sold used only: pick one from today''s used lot'; end if;
    select u.price into price from public.used_lot(today) u where u.glb = c.glb and u.condition = cond;
    if not found then raise exception 'that car is not on the used lot today'; end if;
  end if;
  if c.paintable then
    if col is null then col := (public.car_palette())[1]; end if;
    if not (col = any (public.car_palette())) then raise exception 'pick one of the dealer''s paint colours'; end if;
  else
    col := null;
  end if;
  select count(*) into n from public.player_cars where owner = uid;
  lim := public.car_limit(uid);
  if n >= lim then
    raise exception 'no free garage slot (% of % used): sell a car or move to a home with a bigger garage', n, lim;
  end if;
  fee := greatest(public.econ_num('car_registration_min'), round(price * public.econ_num('car_registration_pct')))::int;
  if bal < price + fee then
    raise exception 'not enough TC: this car costs % TC with registration, you have % TC', price + fee, bal;
  end if;
  insert into public.player_cars (owner, glb, colour, condition, price_paid, fee_paid)
  values (uid, c.glb, col, cond, price, fee) returning id into car_id;
  insert into public.ledger (user_id, amount, kind, ref) values (uid, -price, 'car', 'car:' || car_id || ':' || c.glb);
  insert into public.ledger (user_id, amount, kind, ref) values (uid, -fee, 'fee', 'registration:' || car_id || ':' || c.glb);
  insert into public.city_treasury (amount, kind, ref) values (fee, 'registration', 'car:' || car_id);
  select balance into bal from public.wallets where user_id = uid;
  return jsonb_build_object('car_id', car_id, 'glb', c.glb, 'name', c.name, 'condition', cond, 'colour', col,
    'price', price, 'fee', fee, 'balance', bal);
end $$;

create or replace function public.sell_car(p_car_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  pc public.player_cars;
  v int;
  bal bigint;
begin
  if uid is null then raise exception 'not signed in'; end if;
  perform 1 from public.wallets where user_id = uid for update;
  select * into pc from public.player_cars where id = p_car_id and owner = uid for update;
  if not found then raise exception 'that car is not yours'; end if;
  v := public.car_buyback(pc);
  delete from public.player_cars where id = pc.id;
  insert into public.ledger (user_id, amount, kind, ref) values (uid, v, 'car_sale', 'car:' || pc.id || ':' || pc.glb);
  select balance into bal from public.wallets where user_id = uid;
  return jsonb_build_object('car_id', pc.id, 'glb', pc.glb, 'amount', v, 'balance', bal);
end $$;

revoke all on function public.car_palette(), public.car_condition_mult(text), public.used_lot(date),
  public.car_buyback(public.player_cars), public.car_limit(uuid), public.cars_force_sell(uuid, int), public.my_cars(),
  public.buy_car(text, text, text), public.sell_car(uuid) from public, anon, authenticated;
grant execute on function public.car_palette(), public.used_lot(date) to anon, authenticated;
grant execute on function public.my_cars(), public.buy_car(text, text, text), public.sell_car(uuid) to authenticated;
