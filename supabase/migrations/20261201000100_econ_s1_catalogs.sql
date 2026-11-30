-- Motoropolis Online - Season 1 economy (1/4): settings, ledger kinds, car and home catalogs, city treasury.
-- Source of the numbers: docs/ECONOMY_S1.md + docs/economy_s1_draft.json (branch wip-prices), owner-approved parts:
--   currency TorqueCoins (TC); cars and houses = 10% of the real price; hypercars compressed and auction-only
--   (F40 95,500 TC); everyone starts at 0 TC; no loans (wallets.balance >= 0 stays).
-- Owner decisions of 1 Dec 2026: registration 3% (min 40 TC); dealer buy-back 70% (modern cars -15% on first resale,
--   classics keep value); deposit 7 days of rent (not for the starter room); selling a home to the city 70%;
--   every player has a home (a starter room at least); a car needs a garage slot at home (no street parking);
--   rent is charged only on played days.
-- Money still moves only through SECURITY DEFINER functions that insert ledger rows (phase 1 invariant:
-- wallets.balance = sum(ledger.amount)). The browser can only read these tables.

-- ------------------------------------------------------------------ tunable settings (owner can edit in the SQL editor)
create table if not exists public.econ_config (
  key text primary key,
  value numeric not null,
  note text
);
alter table public.econ_config enable row level security;
drop policy if exists econ_config_read on public.econ_config;
create policy econ_config_read on public.econ_config for select to anon, authenticated using (true);
revoke all on public.econ_config from anon, authenticated;
grant select on public.econ_config to anon, authenticated;

insert into public.econ_config (key, value, note) values
  ('car_registration_pct',  0.03, 'registration + plates, share of the car price, paid on every purchase (draft section 8)'),
  ('car_registration_min',  40,   'minimum registration fee in TC'),
  ('npc_buyback',           0.70, 'dealer buy-back = car value x this (draft section 4.3)'),
  ('first_resale_drop',     0.15, 'modern cars lose this share on first resale (classics do not)'),
  ('per_1000km_modern',     0.01, 'value lost per 1,000 km / 620 mi driven, modern cars'),
  ('per_1000km_classic',    0.005,'value lost per 1,000 km / 620 mi driven, classics'),
  ('floor_modern',          0.45, 'value floor, modern cars'),
  ('floor_classic',         0.70, 'value floor, classics'),
  ('rent_deposit_days',     7,    'move-in deposit = this many days of rent (refunded on moving out; none for the starter room)'),
  ('rent_evict_days',       14,   'unpaid PLAYED days of rent before eviction to the starter room (deposit kept)'),
  ('house_buyback',         0.70, 'selling an owned home back to the city = price paid x this'),
  ('mgr_missed_days',       3,    'managers and CEOs who miss this many Lisbon days in a row lose the post (approved)')
  -- days needed for each promotion: job_catalog.min_days (10 / 35 / 70), set in migration 000103
on conflict (key) do nothing;

create or replace function public.econ_num(p_key text) returns numeric
language sql stable security definer set search_path = '' as $$
  select value from public.econ_config where key = p_key
$$;
revoke all on function public.econ_num(text) from public, anon, authenticated;

-- ------------------------------------------------------------------ ledger kinds
-- The CHECK is rebuilt as the UNION of the kinds it allows now and the ones below (same method as wip-items), so the
-- order in which the branches' migrations run does not matter:
--   phase 1: salary signup adjust purchase
--   S1 economy (this file): car car_sale fee rent deposit refund house house_sale tax
--   items / inventory (wip-items): purchase_item service labour market_sale market_fee
do $$
declare
  r record;
  kinds text[] := array['salary','signup','adjust','purchase'];
  want text[] := array['car','car_sale','fee','rent','deposit','refund','house','house_sale','tax',
                       'purchase_item','service','labour','market_sale','market_fee'];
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

-- ------------------------------------------------------------------ city treasury (fees and taxes; spent in phase 7)
create table if not exists public.city_treasury (
  id bigserial primary key,
  amount bigint not null check (amount > 0),
  kind text not null,
  ref text,
  created_at timestamptz not null default now()
);
alter table public.city_treasury enable row level security;   -- no policies: nobody reads it from the browser
revoke all on public.city_treasury from anon, authenticated;
revoke all on sequence public.city_treasury_id_seq from anon, authenticated;
create or replace function public.treasury_immutable() returns trigger
language plpgsql set search_path = '' as $$ begin raise exception 'city_treasury rows are append-only'; end $$;
drop trigger if exists city_treasury_no_change on public.city_treasury;
create trigger city_treasury_no_change before update or delete on public.city_treasury
  for each row execute function public.treasury_immutable();
revoke all on function public.treasury_immutable() from public, anon, authenticated;

-- ------------------------------------------------------------------ car catalog (S1 prices)
-- glb = the city's 3D model id (src/data/cars/models.json); name = the model shown in the city;
-- ref_label = the real-world reference the price is based on (draft section 4.1).
-- sale: new = dealership, any day; used = NPC used lot (daily stock, condition x price); auction = limited units
-- (phase 5, not buyable yet); none = not for sale (fleet). paintable = the model takes a paint colour.
create table if not exists public.car_catalog (
  glb text primary key check (glb ~ '^[a-z0-9_]{1,24}$'),
  name text not null,
  ref_label text not null,
  real_usd int not null check (real_usd > 0),
  price int not null check (price > 0),
  sale text not null check (sale in ('new','used','auction','none')),
  cls text not null,
  units_s1 int check (units_s1 is null or units_s1 > 0),
  paintable boolean not null default true,
  sort int not null default 0
);
alter table public.car_catalog enable row level security;
drop policy if exists car_catalog_read on public.car_catalog;
create policy car_catalog_read on public.car_catalog for select to anon, authenticated using (true);
revoke all on public.car_catalog from anon, authenticated;
grant select on public.car_catalog to anon, authenticated;

insert into public.car_catalog (glb, name, ref_label, real_usd, price, sale, cls, units_s1, paintable, sort) values
  ('miata', 'Mazda MX-5 Miata (NA)', '1989 Japanese roadster 1.6 (MX-5 NA)', 12000, 1200, 'used', 'classic', null, false, 1),
  ('sedan98', 'BMW 323i (E46)', '1999 BMW 323i (E46), used', 7000, 700, 'used', 'used', null, false, 2),
  ('taxi', 'Ford Crown Victoria taxi', 'City taxi (fleet sedan)', 30000, 3000, 'none', 'fleet', null, false, 3),
  ('rwd24', 'Subaru BRZ (ZD8)', 'Japanese RWD coupe 2.4 (GR86 / BRZ)', 31000, 3100, 'new', 'entry', null, true, 4),
  ('wrxsti', '2018 Japanese AWD turbo sedan 2.5', '2018 Japanese AWD turbo sedan 2.5 (WRX STI)', 30000, 3000, 'used', 'used', null, true, 5),
  ('ae86', 'Toyota Sprinter Trueno (AE86)', '1983 Japanese hatchback 1.6 (AE86)', 35000, 3500, 'used', 'classic', null, false, 6),
  ('evo9', 'Mitsubishi Lancer Evolution IX', '2006 Japanese rally sedan AWD (Evo IX)', 40000, 4000, 'used', 'used', null, true, 7),
  ('hothatch', 'Honda Civic Type R (FL5)', 'Hot hatch 2.0 turbo (Golf R / Type R class)', 45000, 4500, 'new', 'mid', null, true, 8),
  ('offroad', 'Ford Ranger Raptor', 'Ford Ranger Raptor (US MSRP)', 56000, 5600, 'new', 'mid', null, true, 9),
  ('r32', 'Nissan Skyline GT-R (R32)', '1989 Japanese AWD coupe 2.6 (Skyline GT-R R32)', 60000, 6000, 'used', 'classic', null, true, 10),
  ('viper', 'Dodge Viper RT/10', '1992 American V10 roadster (Viper RT/10)', 60000, 6000, 'used', 'classic', null, false, 11),
  ('challenger', 'Dodge Challenger SRT Super Stock', '2020 American muscle coupe (Hellcat class)', 72000, 7200, 'new', 'upper', null, true, 12),
  ('fastback65', '1965 Ford Mustang Fastback', '1965 American fastback V8 (Mustang K-code)', 75000, 7500, 'used', 'classic', null, true, 13),
  ('sport3', 'BMW M3 (G80)', 'German sport sedan 3.0 (M3 class)', 78000, 7800, 'new', 'upper', null, true, 14),
  ('mach1', 'Ford Mustang Mach 1', '1969 Mustang Mach 1 (428 CJ)', 90000, 9000, 'used', 'classic', null, false, 15),
  ('coupe85', 'BMW M3 (E30)', '1985 German coupe 2.3 (E30 M3 class)', 95000, 9500, 'used', 'classic', null, true, 16),
  ('f150raptor', 'Ford F-150 Raptor', 'Ford F-150 Raptor (US MSRP)', 80000, 8000, 'new', 'upper', null, true, 16),
  ('sportsaloon', 'Porsche Panamera Sport Turismo', 'Porsche Panamera 4 Sport Turismo (MSRP)', 115000, 11500, 'new', 'upper', null, true, 17),
  ('jgt98', 'Toyota Supra Turbo (A80)', '1998 Japanese GT 3.0 turbo (Supra Mk4 Turbo)', 110000, 11000, 'used', 'classic', null, true, 18),
  ('charger', '1970 Dodge Charger R/T (blown)', '1970 American muscle car V8 supercharged', 130000, 13000, 'used', 'classic', null, false, 19),
  ('v8sport', 'Chevrolet Corvette Sting Ray (C2)', '1963 American coupe V8 (split-window class)', 150000, 15000, 'used', 'classic', null, true, 20),
  ('saloon90', 'Mercedes-Benz 190E 2.5-16 Evo II', '1990 Evo sedan 2.5 (190E Evo class)', 150000, 15000, 'used', 'classic', null, true, 21),
  ('rearturbo', 'Porsche 911 GT2 (997)', 'German rear-engine turbo coupe (911 class)', 160000, 16000, 'new', 'super', null, true, 22),
  ('etype', 'Jaguar E-Type V12 Roadster (S3)', '1961 British roadster (E-Type S1)', 160000, 16000, 'used', 'classic', null, false, 23),
  ('midv10', 'Audi R8 V10 performance', 'Mid-engine supercar V10 (R8 V10 class)', 210000, 21000, 'new', 'super', null, true, 24),
  ('awd99', 'Nissan Skyline GT-R (R34)', '1999 Japanese AWD coupe (Skyline GT-R R34)', 220000, 22000, 'used', 'classic', null, true, 25),
  ('urus', 'Lamborghini Urus', 'Italian super SUV V8 (Urus)', 240000, 24000, 'new', 'super', null, false, 26),
  ('huracan', 'Lamborghini Huracán', 'Lamborghini Huracán', 260000, 26000, 'new', 'super', null, false, 27),
  ('svj', 'Lamborghini Aventador SVJ', 'Italian V12 supercar (Aventador SVJ)', 550000, 51500, 'auction', 'hyper', 5, false, 28),
  ('gt12', 'Ferrari 599 GTB Fiorano', 'Ferrari 599 GTB Fiorano (used market value)', 220000, 22000, 'used', 'super', null, true, 26),
  ('p1', 'McLaren P1', 'British hybrid hypercar (P1)', 1600000, 76000, 'auction', 'hyper', 2, false, 30),
  ('venom', 'Hennessey Venom F5', 'American twin-turbo V8 hypercar (Venom F5)', 2100000, 84000, 'auction', 'hyper', 1, true, 31),
  ('amgone', 'Mercedes-AMG ONE', 'German F1-engine hypercar (AMG ONE)', 2700000, 92000, 'auction', 'hyper', 1, false, 32),
  ('f40', 'Ferrari F40', '1987 Italian twin-turbo supercar (F40)', 3000000, 95500, 'auction', 'hyper', 1, false, 33)
on conflict (glb) do update set name = excluded.name, ref_label = excluded.ref_label, real_usd = excluded.real_usd,
  price = excluded.price, sale = excluded.sale, cls = excluded.cls, units_s1 = excluded.units_s1,
  paintable = excluded.paintable, sort = excluded.sort;

-- ------------------------------------------------------------------ homes (rent per day / buy price, garage slots)
-- draft section 7.1. rent_day null = cannot be rented; buy_price null = cannot be bought.
-- starter: the room every player gets (cheap rent, no deposit, cannot be bought). garage_slots = cars; fridge,
-- shelves, wardrobe = item storage sizes handed to wip-items (public.items_set_home).
create table if not exists public.house_catalog (
  code text primary key check (code ~ '^[a-z0-9_]{1,24}$'),
  name text not null,
  rent_day int check (rent_day is null or rent_day >= 0),
  buy_price int check (buy_price is null or buy_price > 0),
  real_usd int,
  garage_slots int not null default 0 check (garage_slots >= 0),
  fridge int not null default 0 check (fridge >= 0),
  shelves int not null default 0 check (shelves >= 0),
  wardrobe int not null default 0 check (wardrobe >= 0),
  starter boolean not null default false,
  sort int not null default 0
);
create unique index if not exists house_catalog_one_starter on public.house_catalog (starter) where starter;
alter table public.house_catalog enable row level security;
drop policy if exists house_catalog_read on public.house_catalog;
create policy house_catalog_read on public.house_catalog for select to anon, authenticated using (true);
revoke all on public.house_catalog from anon, authenticated;
grant select on public.house_catalog to anon, authenticated;

insert into public.house_catalog (code, name, rent_day, buy_price, real_usd, garage_slots, fridge, shelves, wardrobe, starter, sort) values
  ('room',        'Starter room',         10,  null,   null,    1,  6, 10, 10, true,  1),
  ('studio',      'Studio',               20,  11500,  115000,  1, 12, 20, 30, false, 2),
  ('flat1',       '1-bed flat',           35,  21500,  215000,  2, 12, 20, 30, false, 3),
  ('flat2',       '2-bed flat + garage',  60,  35000,  350000,  2, 12, 30, 40, false, 4),
  ('house',       'House + 2-car garage', 110, 60000,  600000,  2, 16, 40, 50, false, 5),
  ('villa',       'Villa + 4-car garage', null,150000, 1500000, 4, 20, 60, 80, false, 6),
  ('penthouse',   'Penthouse',            250, 250000, 2500000, 3, 16, 40, 60, false, 7)
on conflict (code) do update set name = excluded.name, rent_day = excluded.rent_day, buy_price = excluded.buy_price,
  real_usd = excluded.real_usd, garage_slots = excluded.garage_slots, fridge = excluded.fridge, shelves = excluded.shelves,
  wardrobe = excluded.wardrobe, starter = excluded.starter, sort = excluded.sort;

-- ------------------------------------------------------------------ player notices (promotion, lost post, eviction)
-- Written only by the economy functions; the player reads their own (the panel shows the latest ones).
create table if not exists public.econ_events (
  id bigserial primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null check (kind in ('promoted','demoted','job_lost','evicted','rent_owed','cars_sold')),
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists econ_events_user_idx on public.econ_events (user_id, created_at desc);
alter table public.econ_events enable row level security;
drop policy if exists econ_events_select_own on public.econ_events;
create policy econ_events_select_own on public.econ_events for select to authenticated using (user_id = (select auth.uid()));
revoke all on public.econ_events from anon, authenticated;
grant select on public.econ_events to authenticated;
revoke all on sequence public.econ_events_id_seq from anon, authenticated;
