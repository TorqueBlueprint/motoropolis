-- Motoropolis Online - Season 1 economy (1/4): settings, ledger kinds, car and home catalogs, city treasury.
-- Source of the numbers: docs/ECONOMY_S1.md + docs/economy_s1_draft.json (branch wip-prices), owner-approved parts:
--   currency TorqueCoins (TC); cars and houses = 10% of the real price; hypercars compressed and auction-only
--   (F40 95,500 TC); everyone starts at 0 TC; no loans (wallets.balance >= 0 stays).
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
  ('street_parking_spots',  1,    'cars a player may own on top of the garage slots of their home'),
  ('rent_deposit_days',     7,    'move-in deposit = this many days of rent (refunded on moving out)'),
  ('rent_evict_days',       14,   'unpaid rent days before eviction (deposit kept)'),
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
-- One list for every agent's kinds so that applying the migrations in any order keeps all of them:
--   phase 1: salary signup adjust purchase
--   S1 economy (this file): car car_sale fee rent deposit refund house house_sale tax
--   items / inventory (docs/ONLINE_ITEMS.md, wip-items): purchase_item labour market_sale market_fee
alter table public.ledger drop constraint if exists ledger_kind_check;
alter table public.ledger add constraint ledger_kind_check check (kind in (
  'salary','signup','adjust','purchase',
  'car','car_sale','fee','rent','deposit','refund','house','house_sale','tax',
  'purchase_item','labour','market_sale','market_fee'));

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
  ('sedan98', 'BMW 323i (E46)', '1998 German sedan (E39 5 Series class)', 12000, 1200, 'used', 'used', null, false, 2),
  ('taxi', 'Ford Crown Victoria taxi', 'City taxi (fleet sedan)', 30000, 3000, 'none', 'fleet', null, false, 3),
  ('rwd24', 'Subaru BRZ (ZD8)', 'Japanese RWD coupe 2.4 (GR86 / BRZ)', 31000, 3100, 'new', 'entry', null, true, 4),
  ('wrxsti', '2018 Japanese AWD turbo sedan 2.5', '2018 Japanese AWD turbo sedan 2.5 (WRX STI)', 30000, 3000, 'used', 'used', null, true, 5),
  ('ae86', 'Toyota Sprinter Trueno (AE86)', '1983 Japanese hatchback 1.6 (AE86)', 35000, 3500, 'used', 'classic', null, false, 6),
  ('evo9', 'Mitsubishi Lancer Evolution IX', '2006 Japanese rally sedan AWD (Evo IX)', 40000, 4000, 'used', 'used', null, true, 7),
  ('hothatch', 'Honda Civic Type R (FL5)', 'Hot hatch 2.0 turbo (Golf R / Type R class)', 45000, 4500, 'new', 'mid', null, true, 8),
  ('offroad', 'Ford Ranger Raptor', 'Off-road pickup V6 (Tacoma TRD Pro class)', 52000, 5200, 'new', 'mid', null, true, 9),
  ('r32', 'Nissan Skyline GT-R (R32)', '1989 Japanese AWD coupe 2.6 (Skyline GT-R R32)', 60000, 6000, 'used', 'classic', null, true, 10),
  ('viper', 'Dodge Viper RT/10', '1992 American V10 roadster (Viper RT/10)', 60000, 6000, 'used', 'classic', null, false, 11),
  ('challenger', 'Dodge Challenger SRT Super Stock', '2020 American muscle coupe (Hellcat class)', 72000, 7200, 'new', 'upper', null, true, 12),
  ('fastback65', '1965 Ford Mustang Fastback', '1965 American fastback V8 (Mustang K-code)', 75000, 7500, 'used', 'classic', null, true, 13),
  ('sport3', 'BMW M3 (G80)', 'German sport sedan 3.0 (M3 class)', 78000, 7800, 'new', 'upper', null, true, 14),
  ('mach1', 'Ford Mustang Mach 1', '1969 Mustang Mach 1 (428 CJ)', 90000, 9000, 'used', 'classic', null, false, 15),
  ('coupe85', 'BMW M3 (E30)', '1985 German coupe 2.3 (E30 M3 class)', 95000, 9500, 'used', 'classic', null, true, 16),
  ('sportsaloon', 'Porsche Panamera Sport Turismo', 'Sport saloon 4-door (M5 / E63 class)', 110000, 11000, 'new', 'upper', null, true, 17),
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
  ('gt12', 'Ferrari 599 GTB Fiorano', 'Italian GT V12 (599 GTO)', 800000, 59000, 'auction', 'hyper', 3, true, 29),
  ('p1', 'McLaren P1', 'British hybrid hypercar (P1)', 1600000, 76000, 'auction', 'hyper', 2, false, 30),
  ('venom', 'Hennessey Venom F5', 'American twin-turbo V8 hypercar (Venom F5)', 2100000, 84000, 'auction', 'hyper', 1, true, 31),
  ('amgone', 'Mercedes-AMG ONE', 'German F1-engine hypercar (AMG ONE)', 2700000, 92000, 'auction', 'hyper', 1, false, 32),
  ('f40', 'Ferrari F40', '1987 Italian twin-turbo supercar (F40)', 3000000, 95500, 'auction', 'hyper', 1, false, 33)
on conflict (glb) do update set name = excluded.name, ref_label = excluded.ref_label, real_usd = excluded.real_usd,
  price = excluded.price, sale = excluded.sale, cls = excluded.cls, units_s1 = excluded.units_s1,
  paintable = excluded.paintable, sort = excluded.sort;

-- ------------------------------------------------------------------ homes (rent per day / buy price, garage slots)
-- draft section 7.1. rent_day null = cannot be rented; buy_price null = cannot be bought.
create table if not exists public.house_catalog (
  code text primary key check (code ~ '^[a-z0-9_]{1,24}$'),
  name text not null,
  rent_day int check (rent_day is null or rent_day >= 0),
  buy_price int check (buy_price is null or buy_price > 0),
  real_usd int,
  garage_slots int not null default 0 check (garage_slots >= 0),
  sort int not null default 0
);
alter table public.house_catalog enable row level security;
drop policy if exists house_catalog_read on public.house_catalog;
create policy house_catalog_read on public.house_catalog for select to anon, authenticated using (true);
revoke all on public.house_catalog from anon, authenticated;
grant select on public.house_catalog to anon, authenticated;

insert into public.house_catalog (code, name, rent_day, buy_price, real_usd, garage_slots, sort) values
  ('shared_room', 'Shared room',          10,  null,   null,    0, 1),
  ('studio',      'Studio',               20,  11500,  115000,  1, 2),
  ('flat1',       '1-bed flat',           35,  21500,  215000,  1, 3),
  ('flat2',       '2-bed flat + garage',  60,  35000,  350000,  2, 4),
  ('house',       'House + 2-car garage', 110, 60000,  600000,  2, 5),
  ('villa',       'Villa + 4-car garage', null,150000, 1500000, 4, 6),
  ('penthouse',   'Penthouse',            250, 250000, 2500000, 3, 7)
on conflict (code) do update set name = excluded.name, rent_day = excluded.rent_day, buy_price = excluded.buy_price,
  real_usd = excluded.real_usd, garage_slots = excluded.garage_slots, sort = excluded.sort;
-- (the free "Shelter bed" of the draft is simply "no home": nothing to rent)

-- ------------------------------------------------------------------ player notices (promotion, lost post, eviction)
-- Written only by the economy functions; the player reads their own (the panel shows the latest ones).
create table if not exists public.econ_events (
  id bigserial primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null check (kind in ('promoted','demoted','job_lost','evicted','rent_owed')),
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
