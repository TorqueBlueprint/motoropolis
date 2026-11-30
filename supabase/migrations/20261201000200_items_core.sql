-- Motoropolis Online - items phase 1 (docs/ONLINE_ITEMS.md): item catalogue, item instances in real places
-- (pocket / fridge / garage / trunk / wardrobe / installed / market), Food and Drink needs, car parts with slow wear,
-- an append-only item ledger. Every change goes through the SECURITY DEFINER functions below; the API roles can only
-- SELECT their own rows (RLS). Money moves are rows in the existing append-only `ledger` (wallet trigger applies them).
--
-- Apply order: 20261201000200_items_core.sql, 20261201000201_items_catalog.sql (generated), 20261201000202_items_backfill.sql.
--
-- Soft dependencies on the other Online branches:
--  * public.player_cars (wip-econ, migrations 000100-000199: car purchases). Only (id uuid, owner uuid, glb text) is used.
--    If it does not exist yet, a minimal compatible table is created here (create only when missing). wip-econ must
--    then ALTER it (add columns) rather than CREATE it, or use "create table if not exists".
--  * Homes (wip-econ): this file keeps the storage sizes in public.player_storage. When a player rents or buys a home,
--    wip-econ calls public.items_set_home(user, fridge, garage, wardrobe) (service role / its own SECURITY DEFINER code).
--    Owner (30 Nov): every player starts in a basic rented room WITH a small garage and fridge; wip-econ creates it and
--    calls items_set_home(uid, 6, 10, 10) (fridge 6, garage 10, wardrobe 10) unless it decides other sizes. No home row
--    yet = pocket only. Bigger homes: e.g. fridge 12, garage 20, wardrobe 30.
--  * Shifts: the Food/Drink gate (< 10 = no shift) and the per-shift cost (-15 food, -20 drink) run in a BEFORE INSERT
--    trigger on public.salary_claims, so they work with today's claim_salary() and with any rewrite of it that still
--    inserts the day's salary_claims row. A future start_shift() can call public.needs_shift_gate(uid, apply) directly.
--  * Ledger kinds: the ledger.kind CHECK is rebuilt as the UNION of whatever kinds it allows now and the item kinds
--    below, so it does not matter whether wip-econ's kind change ran first. If a later migration redefines the check
--    with a fixed list, it must keep: purchase_item, service, labour, market_sale, market_fee.

-- ------------------------------------------------------------------------------------------------ ledger kinds
do $$
declare
  r record;
  kinds text[] := array['salary','signup','adjust','purchase'];
  want text[] := array['purchase_item','service','labour','market_sale','market_fee'];
  lst text;
begin
  for r in select c.conname, pg_get_constraintdef(c.oid) as def from pg_constraint c
           where c.conrelid = 'public.ledger'::regclass and c.contype = 'c' and pg_get_constraintdef(c.oid) ~ '\mkind\M' loop
    kinds := kinds || array(select m[1] from regexp_matches(r.def, '''([a-z_]+)''', 'g') as m);
    execute format('alter table public.ledger drop constraint %I', r.conname);
  end loop;
  select string_agg(quote_literal(k), ',' order by k) into lst from (select distinct unnest(kinds || want) as k) s;
  execute 'alter table public.ledger add constraint ledger_kind_check check (kind in (' || lst || '))';
end $$;

-- ------------------------------------------------------------------------------------------------ cars (soft dependency)
do $$
begin
  if to_regclass('public.player_cars') is null then
    create table public.player_cars (
      id uuid primary key default gen_random_uuid(),
      owner uuid not null references public.profiles(id) on delete cascade,
      glb text not null,
      created_at timestamptz not null default now()
    );
    create index player_cars_owner_idx on public.player_cars (owner);
    alter table public.player_cars enable row level security;
    create policy player_cars_select_own on public.player_cars for select to authenticated using (owner = (select auth.uid()));
    revoke all on public.player_cars from anon, authenticated;
    grant select on public.player_cars to authenticated;
    raise notice 'items: created a minimal public.player_cars (wip-econ should extend it)';
  end if;
end $$;

-- ------------------------------------------------------------------------------------------------ tables
create table public.item_catalog (
  id text primary key check (id ~ '^[a-z0-9_]{2,32}$'),
  name text not null,
  kind text not null check (kind in ('food','drink','part','tool','clothing','furniture','collectible')),
  slot text check (slot is null or slot in ('intake','exhaust','ecu','turbo','tyres','brakes','suspension','clutch','gearbox','wheels','weight','nitrous')),
  fit text check (fit is null or fit in ('diy','mechanic')),
  labour_h numeric(4,1) not null default 0 check (labour_h >= 0),
  stack int not null default 1 check (stack between 1 and 10),
  uses int not null default 1 check (uses between 1 and 10),
  price_tc int not null check (price_tc >= 0),
  effects jsonb not null default '{}'::jsonb,
  fits text not null default 'any' check (fits in ('any','turbo','na')),
  shop text[] not null default '{}',
  on_sale boolean not null default true,
  rarity text not null default 'common',
  wear_mult numeric(3,1) not null default 1 check (wear_mult > 0),
  sort int not null default 0,
  check ((kind = 'part') = (slot is not null and fit is not null))
);

-- aspiration per car model (key = glb, as in src/data/cars/drag_specs.json): T turbo, S supercharged, NA
create table public.item_car_specs (
  glb text primary key,
  asp text not null check (asp in ('T','S','NA')),
  hp int not null,
  kg int not null,
  rim int not null default 17 check (rim between 15 and 20)   -- wheel diameter in inches (src/data/online/rims.json)
);

-- one tyre in TC by rim diameter (ECONOMY_S1 section 5); a tyre set = 4 x this x the tyre's effects.tyre_mult
create table public.item_rims (
  rim int primary key check (rim between 15 and 20),
  tyre_tc int not null check (tyre_tc > 0)
);

create table public.player_storage (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  fridge int not null default 0 check (fridge between 0 and 60),
  garage int not null default 0 check (garage between 0 and 100),
  garage_bonus int not null default 0 check (garage_bonus between 0 and 40),   -- garage shelves (+10 each, max 4)
  wardrobe int not null default 0 check (wardrobe between 0 and 100),
  updated_at timestamptz not null default now()
);

create table public.items (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null references public.profiles(id) on delete cascade,
  item_id text not null references public.item_catalog(id),
  qty int not null default 1 check (qty between 1 and 10),
  uses int not null default 1 check (uses between 0 and 10),          -- portions left (pizza) / nitrous shots
  location text not null check (location in ('pocket','fridge','garage','trunk','wardrobe','installed','market')),
  car_id uuid references public.player_cars(id) on delete cascade,  -- trunk / installed only
  condition numeric(5,2) not null default 100 check (condition between 0 and 100),
  size int check (size is null or size between 15 and 20),          -- tyres: the rim size the set is made for
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((location in ('trunk','installed')) = (car_id is not null))
);
create index items_owner_loc_idx on public.items (owner, location);
create index items_car_idx on public.items (car_id) where car_id is not null;

-- one part per car slot; the part's condition lives on its items row (so it keeps it when removed)
create table public.car_parts (
  car_id uuid not null references public.player_cars(id) on delete cascade,
  slot text not null check (slot in ('intake','exhaust','ecu','turbo','tyres','brakes','suspension','clutch','gearbox','wheels','weight','nitrous')),
  item uuid not null unique references public.items(id) on delete cascade,
  fitted_at timestamptz not null default now(),
  primary key (car_id, slot)
);

-- distance and drag runs per car (wear input), oil change cover, daily caps
create table public.car_usage (
  car_id uuid primary key references public.player_cars(id) on delete cascade,
  km numeric(12,2) not null default 0,
  runs int not null default 0,
  oil_km_left numeric(8,2) not null default 0,
  last_drive_at timestamptz,
  day date,
  day_km numeric(8,2) not null default 0,
  day_runs int not null default 0
);

-- Food and Drink 0-100. They drop only while the player is in the city (position saves and tick_needs heartbeats,
-- each credited at most a few tens of seconds of "online" time) and per shift; never while offline.
create table public.player_needs (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  food numeric(6,3) not null default 100 check (food between 0 and 100),
  drink numeric(6,3) not null default 100 check (drink between 0 and 100),
  boost numeric(5,2) not null default 0 check (boost between 0 and 50),     -- short energy boost (coffee, energy drink)
  boost_until timestamptz,
  online_at timestamptz,             -- last time online time was credited
  online_s bigint not null default 0,
  updated_at timestamptz not null default now()
);

create table public.item_ledger (
  id bigserial primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  item uuid,                        -- the instance (no FK: the row can be gone, e.g. eaten)
  item_id text not null,
  qty int not null default 1,
  action text not null check (action in ('buy','sell','consume','fit','remove','move','list','withdraw','scrap','grant','service','repair','wear')),
  from_loc text,
  to_loc text,
  car_id uuid,
  tc bigint not null default 0,     -- money moved (negative = paid), also in public.ledger
  note text,
  created_at timestamptz not null default now()
);
create index item_ledger_user_created_idx on public.item_ledger (user_id, created_at desc);
create trigger item_ledger_no_update before update on public.item_ledger for each row execute function public.ledger_immutable();
create trigger item_ledger_no_delete before delete on public.item_ledger for each row execute function public.ledger_no_delete();
create trigger item_ledger_no_truncate before truncate on public.item_ledger for each statement execute function public.ledger_immutable();

-- ------------------------------------------------------------------------------------------------ RLS (read own rows only)
alter table public.item_catalog enable row level security;
alter table public.item_car_specs enable row level security;
alter table public.item_rims enable row level security;
alter table public.player_storage enable row level security;
alter table public.items enable row level security;
alter table public.car_parts enable row level security;
alter table public.car_usage enable row level security;
alter table public.player_needs enable row level security;
alter table public.item_ledger enable row level security;

create policy item_catalog_read on public.item_catalog for select to anon, authenticated using (true);
create policy item_car_specs_read on public.item_car_specs for select to anon, authenticated using (true);
create policy item_rims_read on public.item_rims for select to anon, authenticated using (true);
create policy player_storage_own on public.player_storage for select to authenticated using (user_id = (select auth.uid()));
create policy items_own on public.items for select to authenticated using (owner = (select auth.uid()));
create policy player_needs_own on public.player_needs for select to authenticated using (user_id = (select auth.uid()));
create policy item_ledger_own on public.item_ledger for select to authenticated using (user_id = (select auth.uid()));
create policy car_parts_own on public.car_parts for select to authenticated
  using (exists (select 1 from public.player_cars c where c.id = car_id and c.owner = (select auth.uid())));
create policy car_usage_own on public.car_usage for select to authenticated
  using (exists (select 1 from public.player_cars c where c.id = car_id and c.owner = (select auth.uid())));

revoke all on public.item_catalog, public.item_car_specs, public.item_rims, public.player_storage, public.items, public.car_parts,
  public.car_usage, public.player_needs, public.item_ledger from anon, authenticated;
grant select on public.item_catalog, public.item_car_specs, public.item_rims to anon, authenticated;
grant select on public.player_storage, public.items, public.car_parts, public.car_usage, public.player_needs, public.item_ledger to authenticated;
revoke all on sequence public.item_ledger_id_seq from anon, authenticated;

-- ------------------------------------------------------------------------------------------------ internal helpers
-- (none of these are callable from the API: execute revoked at the bottom)

-- the signed-in player, with storage + needs rows locked: serialises all item actions of one player
create function public.items_me() returns uuid
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'not signed in'; end if;
  if not exists (select 1 from public.profiles where id = uid) then raise exception 'no profile'; end if;
  insert into public.player_storage (user_id) values (uid) on conflict (user_id) do nothing;
  insert into public.player_needs (user_id) values (uid) on conflict (user_id) do nothing;
  perform 1 from public.player_storage where user_id = uid for update;
  return uid;
end $$;

-- at most 40 item actions per minute per player (buy, move, eat, fit...)
create function public.items_rate(uid uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.item_ledger where user_id = uid and created_at > now() - interval '1 minute'
        and action not in ('grant','wear')) >= 40 then
    raise exception 'Slow down a little: too many item actions in one minute.';
  end if;
end $$;

create function public.items_loc_ok(p_kind text, p_loc text) returns boolean
language sql immutable set search_path = '' as $$
  select case p_loc
    when 'pocket' then p_kind in ('food','drink')
    when 'fridge' then p_kind in ('food','drink')
    when 'garage' then p_kind in ('part','tool')
    when 'trunk' then p_kind in ('food','drink','part','tool','clothing','collectible')
    when 'wardrobe' then p_kind in ('clothing','collectible')
    else false end;
$$;

create function public.items_loc_name(p_loc text) returns text
language sql immutable set search_path = '' as $$
  select case p_loc when 'pocket' then 'pocket' when 'fridge' then 'fridge' when 'garage' then 'garage shelves'
    when 'trunk' then 'car trunk' when 'wardrobe' then 'wardrobe' else p_loc end;
$$;

-- slots (rows) a place holds; 0 = the player does not have it
create function public.items_cap(uid uuid, p_loc text, p_car uuid) returns int
language plpgsql stable security definer set search_path = '' as $$
declare s public.player_storage;
begin
  select * into s from public.player_storage where user_id = uid;
  return case p_loc
    when 'pocket' then 4
    when 'fridge' then coalesce(s.fridge, 0)
    when 'garage' then case when coalesce(s.garage, 0) > 0 then s.garage + s.garage_bonus else 0 end
    when 'wardrobe' then coalesce(s.wardrobe, 0)
    when 'trunk' then case when exists (select 1 from public.player_cars c where c.id = p_car and c.owner = uid) then 6 else 0 end
    else 0 end;
end $$;

create function public.items_used(uid uuid, p_loc text, p_car uuid) returns int
language sql stable security definer set search_path = '' as $$
  select count(*)::int from public.items where owner = uid and location = p_loc and car_id is not distinct from p_car;
$$;

-- add p_qty units of an item to a place: tops up stacks first, then new slots; raises when there is no room
create function public.items_add(uid uuid, p_item text, p_qty int, p_loc text, p_car uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  c public.item_catalog;
  left_ int := p_qty;
  r record;
  n int;
  cap int;
begin
  select * into c from public.item_catalog where id = p_item;
  if not found then raise exception 'unknown item %', p_item; end if;
  if not public.items_loc_ok(c.kind, p_loc) then
    raise exception '% can''t go in your %.', c.name, public.items_loc_name(p_loc);
  end if;
  cap := public.items_cap(uid, p_loc, p_car);
  if cap = 0 then
    raise exception 'You don''t have a % yet.', public.items_loc_name(p_loc);
  end if;
  for r in select id, qty from public.items
           where owner = uid and item_id = p_item and location = p_loc and car_id is not distinct from p_car
             and qty < c.stack and uses = c.uses and condition = 100
           order by created_at for update loop
    exit when left_ <= 0;
    n := least(left_, c.stack - r.qty);
    update public.items set qty = qty + n, updated_at = now() where id = r.id;
    left_ := left_ - n;
  end loop;
  while left_ > 0 loop
    if public.items_used(uid, p_loc, p_car) >= cap then
      raise exception 'No room in your % (% slots).', public.items_loc_name(p_loc), cap;
    end if;
    n := least(left_, c.stack);
    insert into public.items (owner, item_id, qty, uses, location, car_id) values (uid, p_item, n, c.uses, p_loc, p_car);
    left_ := left_ - n;
  end loop;
end $$;

-- one unit (or one portion) used up
create function public.items_take_one(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare i public.items; full_ int;
begin
  select * into i from public.items where id = p_id for update;
  select uses into full_ from public.item_catalog where id = i.item_id;
  if i.uses > 1 then update public.items set uses = uses - 1, updated_at = now() where id = p_id;
  elsif i.qty > 1 then update public.items set qty = qty - 1, uses = full_, updated_at = now() where id = p_id;
  else delete from public.items where id = p_id;
  end if;
end $$;

-- pay from the wallet (append-only ledger; the wallet trigger applies it)
create function public.items_pay(uid uuid, p_amount bigint, p_kind text, p_ref text) returns bigint
language plpgsql security definer set search_path = '' as $$
declare bal bigint;
begin
  if p_amount <= 0 then select balance into bal from public.wallets where user_id = uid; return bal; end if;
  select balance into bal from public.wallets where user_id = uid for update;
  if not found then raise exception 'wallet missing'; end if;
  if bal < p_amount then
    raise exception 'Not enough TC: this costs % TC and you have % TC.', p_amount, bal;
  end if;
  insert into public.ledger (user_id, amount, kind, ref) values (uid, -p_amount, p_kind, p_ref);
  return bal - p_amount;
end $$;

create function public.items_car(uid uuid, p_car uuid) returns text
language plpgsql stable security definer set search_path = '' as $$
declare g text;
begin
  select glb into g from public.player_cars where id = p_car and owner = uid;
  if not found then raise exception 'That car is not yours.'; end if;
  return g;
end $$;

-- condition -> share of the part's effect: full from 100% down to 40%, then in step with condition, nothing at 0%
create function public.items_cond_k(p_cond numeric) returns numeric
language sql immutable set search_path = '' as $$
  select case when p_cond >= 40 then 1 when p_cond <= 0 then 0 else p_cond / 40 end;
$$;

-- Where the player is (owner decision): shop purchases only inside that shop, fridge / garage / wardrobe and DIY car work
-- only at home, NPC repairs only at the Repair Shop. The place is the interior saved by save_position (player_state.place).
-- Positions are saved on entering a building but afterwards only on movement (and at most one write per 5 s), so the
-- saved place counts when it was saved in the last 30 s, or while the player is still online (a needs heartbeat or
-- position save in the last 90 s: the last saved place is still where they stand).
create function public.items_place(uid uuid, p_places text[], p_msg text) returns void
language plpgsql stable security definer set search_path = '' as $$
declare pl text; pu timestamptz; oa timestamptz;
begin
  select s.place, s.updated_at into pl, pu from public.player_state s where s.user_id = uid;
  select n.online_at into oa from public.player_needs n where n.user_id = uid;
  if pl is not null and pl = any(p_places)
     and (pu > now() - interval '30 seconds' or oa > now() - interval '90 seconds') then
    return;
  end if;
  raise exception '%', p_msg;
end $$;

-- ------------------------------------------------------------------------------------------------ needs
-- credit up to p_cap seconds of online time since the last credit (never more than real time, never offline time)
create function public.needs_accrue(uid uuid, p_cap int) returns void
language plpgsql security definer set search_path = '' as $$
declare n public.player_needs; s numeric;
begin
  insert into public.player_needs (user_id) values (uid) on conflict (user_id) do nothing;
  select * into n from public.player_needs where user_id = uid for update;
  s := case when n.online_at is null then 0 else least(p_cap, greatest(0, extract(epoch from now() - n.online_at))) end;
  update public.player_needs
     set food = greatest(0, food - s / 360.0),    -- -1 every 6 min online
         drink = greatest(0, drink - s / 240.0),  -- -1 every 4 min online
         online_s = online_s + s::bigint, online_at = now(), updated_at = now()
   where user_id = uid;
end $$;

create function public.needs_json(uid uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('food', round(n.food, 2), 'drink', round(n.drink, 2),
    'boost', case when n.boost_until > now() then n.boost else 0 end, 'boost_until', n.boost_until,
    'energy', round(least(100, least(n.food, n.drink) + case when n.boost_until > now() then n.boost else 0 end), 2),
    'slow', least(n.food, n.drink) < 25, 'can_work', least(n.food, n.drink) >= 10, 'at', now())
  from public.player_needs n where n.user_id = uid;
$$;

-- shift gate: Food or Drink below 10 = no shift; p_apply = also take the shift's cost (-15 food, -20 drink)
create function public.needs_shift_gate(uid uuid, p_apply boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare n public.player_needs;
begin
  perform public.needs_accrue(uid, 0);
  select * into n from public.player_needs where user_id = uid for update;
  if n.food < 10 or n.drink < 10 then
    raise exception 'You are too % to work. % something first (Food and Drink must be at least 10).',
      case when n.food < 10 and n.drink < 10 then 'hungry and thirsty' when n.food < 10 then 'hungry' else 'thirsty' end,
      case when n.food < 10 and n.drink < 10 then 'Eat and drink' when n.food < 10 then 'Eat' else 'Drink' end;
  end if;
  if p_apply then
    update public.player_needs set food = greatest(0, food - 15), drink = greatest(0, drink - 20), updated_at = now() where user_id = uid;
  end if;
end $$;

-- wired into today's salary flow: the day's salary_claims row is the shift
create function public.items_salary_gate() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public.needs_shift_gate(new.user_id, true);
  return new;
end $$;
create trigger items_salary_gate before insert on public.salary_claims for each row execute function public.items_salary_gate();

-- every accepted position save (walking in the city, at most one per 5 s) counts as online time
create function public.items_position_tick() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public.needs_accrue(new.user_id, 30);
  return null;
end $$;
create trigger items_position_tick after insert or update on public.player_state for each row execute function public.items_position_tick();

-- ------------------------------------------------------------------------------------------------ new players
create function public.items_starter(uid uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.player_storage (user_id) values (uid) on conflict (user_id) do nothing;
  insert into public.player_needs (user_id) values (uid) on conflict (user_id) do nothing;
  -- wip-econ (homes): when its migrations ran first, size the storage from the player's home now (starter room:
  -- fridge 6, garage 10, wardrobe 10); otherwise wip-econ calls items_set_home itself on every home change
  if to_regprocedure('public.home_sync_storage(uuid)') is not null then
    execute 'select public.home_sync_storage($1)' using uid;
  end if;
  if exists (select 1 from public.item_ledger where user_id = uid and action = 'grant' and note = 'starter') then return; end if;
  if not exists (select 1 from public.item_catalog where id = 'sandwich') or not exists (select 1 from public.item_catalog where id = 'water') then return; end if;
  perform public.items_add(uid, 'sandwich', 1, 'pocket', null);
  perform public.items_add(uid, 'water', 2, 'pocket', null);
  insert into public.item_ledger (user_id, item_id, qty, action, to_loc, note) values
    (uid, 'sandwich', 1, 'grant', 'pocket', 'starter'), (uid, 'water', 2, 'grant', 'pocket', 'starter');
end $$;

create function public.items_new_profile() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public.items_starter(new.id);
  return null;
end $$;
create trigger items_new_profile after insert on public.profiles for each row execute function public.items_new_profile();

-- a car that leaves the game (sold to the NPC dealer, scrapped): the trunk is emptied into the garage first
-- (over the garage size if need be: a full garage only blocks adding more). Fitted parts go with the car.
create function public.items_car_gone() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.items set location = 'garage', car_id = null, updated_at = now() where car_id = old.id and location = 'trunk';
  return old;
end $$;
create trigger items_car_gone before delete on public.player_cars for each row execute function public.items_car_gone();

-- hook for wip-econ (homes): set the home storage sizes of a player (0 = none). Not callable from the browser.
create function public.items_set_home(p_user uuid, p_fridge int, p_garage int, p_wardrobe int) returns void
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.player_storage (user_id, fridge, garage, wardrobe) values (p_user, p_fridge, p_garage, p_wardrobe)
  on conflict (user_id) do update set fridge = excluded.fridge, garage = excluded.garage, wardrobe = excluded.wardrobe, updated_at = now();
end $$;

-- ------------------------------------------------------------------------------------------------ car numbers
-- The tuned numbers of a car from its fitted parts (same rules as MTPItems.carNumbers in src/online/items.js):
-- power gains multiply, capped at +60% over stock; worn parts (< 40%) give less; stage 2 needs intake + exhaust.
create function public.car_tune(p_car uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  g text; a text; hp int; kg int;
  pm numeric := 1; kgd numeric := 0; gr numeric := 1; sh numeric := 1; nit numeric := 0; nits numeric := 0; k numeric;
  r record; e jsonb; has_ie boolean;
begin
  select c.glb into g from public.player_cars c where c.id = p_car and (c.owner = auth.uid() or auth.uid() is null);
  if not found then raise exception 'That car is not yours.'; end if;
  select s.asp, s.hp, s.kg into a, hp, kg from public.item_car_specs s where s.glb = g;
  a := coalesce(a, 'NA');
  has_ie := (select count(*) from public.car_parts p where p.car_id = p_car and p.slot in ('intake','exhaust')) = 2;
  for r in select i.condition, i.uses, c.effects from public.car_parts p join public.items i on i.id = p.item
           join public.item_catalog c on c.id = i.item_id where p.car_id = p_car loop
    k := public.items_cond_k(r.condition); e := r.effects;
    if e ? 'power' then pm := pm * (1 + (e->>'power')::numeric * k); end if;
    if a in ('T','S') and e ? 'power_turbo' then pm := pm * (1 + (e->>'power_turbo')::numeric * k); end if;
    if a = 'NA' and e ? 'power_na' then pm := pm * (1 + (e->>'power_na')::numeric * k); end if;
    if e ? 'power_extra' and has_ie then pm := pm * (1 + (e->>'power_extra')::numeric * k); end if;
    if e ? 'kg' then kgd := kgd + (e->>'kg')::numeric * k; end if;
    if e ? 'grip' then gr := gr * (1 + ((e->>'grip')::numeric - 1) * k); end if;
    if e ? 'shift' then sh := sh * (1 - (1 - (e->>'shift')::numeric) * k); end if;
    if e ? 'nitrous' and r.uses > 0 then nit := (e->>'nitrous')::numeric * k; nits := coalesce((e->>'nitrous_s')::numeric, 6); end if;
  end loop;
  pm := least(1.6, pm);
  return jsonb_build_object('glb', g, 'asp', a, 'stock_hp', hp, 'stock_kg', kg, 'power', round(pm, 4),
    'hp', case when hp is null then null else round(hp * pm) end, 'kg_delta', round(kgd, 1),
    'kg', case when kg is null then null else round(kg + kgd) end, 'grip', round(gr, 4), 'shift', round(sh, 4),
    'nitrous', round(nit, 3), 'nitrous_s', nits);
end $$;

-- ------------------------------------------------------------------------------------------------ RPCs (browser)
-- everything the inventory screens need, in one call (does not count as online time)
create function public.my_items() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := public.items_me(); s public.player_storage;
begin
  select * into s from public.player_storage where user_id = uid;
  return jsonb_build_object(
    'needs', public.needs_json(uid),
    'balance', (select balance from public.wallets where user_id = uid),
    'storage', jsonb_build_object('pocket', 4, 'fridge', s.fridge, 'garage', case when s.garage > 0 then s.garage + s.garage_bonus else 0 end,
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

-- heartbeat while the player is in the city (the page calls it about once a minute): up to 75 s of online time
create function public.tick_needs() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'not signed in'; end if;
  if not exists (select 1 from public.profiles where id = uid) then raise exception 'no profile'; end if;
  perform public.needs_accrue(uid, 75);
  return public.needs_json(uid);
end $$;

-- p_for_car: tyres only, the car the set is sized for (price by its rim size)
create function public.buy_item(p_item text, p_qty int default 1, p_dest text default 'pocket', p_car uuid default null, p_for_car uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.items_me();
  c public.item_catalog;
  q int := coalesce(p_qty, 1);
  total bigint; bal bigint; g record; v_rim int; k int;
begin
  perform public.items_rate(uid);
  select * into c from public.item_catalog where id = p_item;
  if not found or not c.on_sale or cardinality(c.shop) = 0 then raise exception 'That item is not for sale.'; end if;
  perform public.items_place(uid, c.shop, 'Go inside the ' || (select string_agg(case x when 'market' then 'Supermarket'
    when 'bomba' then 'gas station shop' when 'pecas' then 'Auto Parts store' when 'oficina' then 'Repair Shop' else x end, ' or the ')
    from unnest(c.shop) as u(x)) || ' to buy ' || c.name || '.');
  if q < 1 or q > 10 then raise exception 'Buy 1 to 10 at a time.'; end if;
  if p_dest not in ('pocket','fridge','garage','trunk','wardrobe') then raise exception 'Pick where it goes.'; end if;
  if p_dest = 'trunk' then perform public.items_car(uid, p_car); elsif p_car is not null then raise exception 'Only the trunk belongs to a car.'; end if;
  total := c.price_tc::bigint * q;
  if c.slot = 'tyres' then
    -- a tyre set is made for one rim size: 4 x the tyre price for that size x the tyre's multiplier
    if p_for_car is null then raise exception 'Pick the car the tyres are for (sets come in its rim size).'; end if;
    perform public.items_car(uid, p_for_car);
    select coalesce(s.rim, 17) into v_rim from public.player_cars pc left join public.item_car_specs s on s.glb = pc.glb where pc.id = p_for_car;
    total := q * round(4 * (select r.tyre_tc from public.item_rims r where r.rim = v_rim) * coalesce((c.effects->>'tyre_mult')::numeric, 1))::bigint;
    if not public.items_loc_ok(c.kind, p_dest) then raise exception '% can''t go in your %.', c.name, public.items_loc_name(p_dest); end if;
    for k in 1..q loop
      if public.items_used(uid, p_dest, p_car) >= public.items_cap(uid, p_dest, p_car) then
        raise exception 'No room in your % (% slots).', public.items_loc_name(p_dest), public.items_cap(uid, p_dest, p_car);
      end if;
      insert into public.items (owner, item_id, qty, uses, location, car_id, size) values (uid, p_item, 1, 1, p_dest, p_car, v_rim);
    end loop;
  elsif c.effects ? 'grant' then
    for g in select key, value::int as n from jsonb_each_text(c.effects->'grant') loop
      perform public.items_add(uid, g.key, g.n * q, p_dest, p_car);
    end loop;
  else
    perform public.items_add(uid, p_item, q, p_dest, p_car);
  end if;
  bal := public.items_pay(uid, total, 'purchase_item', 'item:' || p_item || 'x' || q);
  insert into public.item_ledger (user_id, item_id, qty, action, to_loc, car_id, tc, note)
  values (uid, p_item, q, 'buy', p_dest, p_car, -total, case when v_rim is not null then 'R' || v_rim end);
  return jsonb_build_object('item', p_item, 'qty', q, 'paid', total, 'balance', bal, 'rim', v_rim);
end $$;

create function public.move_item(p_item uuid, p_to text, p_car uuid default null, p_qty int default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.items_me();
  i public.items; c public.item_catalog; n int; cap int;
begin
  perform public.items_rate(uid);
  select * into i from public.items where id = p_item and owner = uid for update;
  if not found then raise exception 'Item not found.'; end if;
  if i.location in ('installed','market') then raise exception 'That item is fitted or listed: take it off first.'; end if;
  if p_to not in ('pocket','fridge','garage','trunk','wardrobe') then raise exception 'You can''t put it there.'; end if;
  if p_to = 'trunk' then perform public.items_car(uid, p_car); elsif p_car is not null then raise exception 'Only the trunk belongs to a car.'; end if;
  if p_to = i.location and p_car is not distinct from i.car_id then raise exception 'It is already there.'; end if;
  if i.location in ('fridge','garage','wardrobe') or p_to in ('fridge','garage','wardrobe') then
    perform public.items_place(uid, array['home'], 'Go home to use your fridge, garage or wardrobe.');
  end if;
  select * into c from public.item_catalog where id = i.item_id;
  n := coalesce(p_qty, i.qty);
  if n < 1 or n > i.qty then raise exception 'Wrong amount.'; end if;
  if not public.items_loc_ok(c.kind, p_to) then raise exception '% can''t go in your %.', c.name, public.items_loc_name(p_to); end if;
  if n = i.qty and (c.stack = 1 or i.uses <> c.uses or i.condition < 100) then
    -- the whole slot moves (keeps its condition / portions left)
    cap := public.items_cap(uid, p_to, p_car);
    if cap = 0 then raise exception 'You don''t have a % yet.', public.items_loc_name(p_to); end if;
    if public.items_used(uid, p_to, p_car) >= cap then raise exception 'No room in your % (% slots).', public.items_loc_name(p_to), cap; end if;
    update public.items set location = p_to, car_id = p_car, updated_at = now() where id = i.id;
  else
    if n = i.qty then delete from public.items where id = i.id;
    else update public.items set qty = qty - n, updated_at = now() where id = i.id; end if;
    perform public.items_add(uid, i.item_id, n, p_to, p_car);
  end if;
  insert into public.item_ledger (user_id, item, item_id, qty, action, from_loc, to_loc, car_id)
  values (uid, i.id, i.item_id, n, 'move', i.location, p_to, coalesce(p_car, i.car_id));
  return jsonb_build_object('moved', n, 'to', p_to);
end $$;

-- eat / drink (pocket, car trunk or fridge), or put up a garage shelf
create function public.consume_item(p_item uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.items_me();
  i public.items; c public.item_catalog; e jsonb; s public.player_storage;
begin
  perform public.items_rate(uid);
  select * into i from public.items where id = p_item and owner = uid for update;
  if not found then raise exception 'Item not found.'; end if;
  select * into c from public.item_catalog where id = i.item_id; e := c.effects;
  if c.kind in ('food','drink') then
    if i.location not in ('pocket','trunk','fridge') then raise exception 'Take it out first.'; end if;
    if e ? 'home' and i.location <> 'fridge' then raise exception 'A ready meal needs a microwave: have it at home, from your fridge.'; end if;
    if i.location = 'fridge' then perform public.items_place(uid, array['home'], 'Go home to eat or drink from your fridge.'); end if;
    perform public.needs_accrue(uid, 0);
    update public.player_needs
       set food = least(100, food + coalesce((e->>'food')::numeric, 0)),
           drink = least(100, drink + coalesce((e->>'drink')::numeric, 0)),
           boost = case when e ? 'energy' then least(50, case when boost_until > now() then boost else 0 end + (e->>'energy')::numeric) else boost end,
           boost_until = case when e ? 'energy' then now() + interval '30 minutes' else boost_until end,
           updated_at = now()
     where user_id = uid;
  elsif e ? 'garage_slots' then
    select * into s from public.player_storage where user_id = uid;
    if i.location <> 'garage' or s.garage = 0 then raise exception 'Put the shelf up in your home garage.'; end if;
    perform public.items_place(uid, array['home'], 'Go home to put the shelf up in your garage.');
    if s.garage_bonus + (e->>'garage_slots')::int > 40 then raise exception 'Your garage has room for 4 extra shelves at most.'; end if;
    update public.player_storage set garage_bonus = garage_bonus + (e->>'garage_slots')::int, updated_at = now() where user_id = uid;
  else
    raise exception 'You can''t use % like that.', c.name;
  end if;
  perform public.items_take_one(i.id);
  insert into public.item_ledger (user_id, item, item_id, qty, action, from_loc) values (uid, i.id, i.item_id, 1, 'consume', i.location);
  return jsonb_build_object('needs', public.needs_json(uid), 'item', i.item_id);
end $$;

-- DIY: a bolt-on part from the garage shelves (or this car's trunk) onto the car, in the home garage, with a toolbox.
-- A part already in that slot goes back where the new one came from.
create function public.fit_part_diy(p_item uuid, p_car uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.items_me();
  g text; a text; i public.items; c public.item_catalog; old_ uuid; nd text;
begin
  perform public.items_rate(uid);
  g := public.items_car(uid, p_car);
  if (select garage from public.player_storage where user_id = uid) = 0 then
    raise exception 'You need a home with a garage to fit parts yourself.';
  end if;
  perform public.items_place(uid, array['home'], 'Go home: parts are fitted in your home garage.');
  if not exists (select 1 from public.items where owner = uid and item_id = 'toolbox' and location in ('garage','trunk')) then
    raise exception 'You need a basic toolbox (Auto Parts store) in your garage or trunk.';
  end if;
  select * into i from public.items where id = p_item and owner = uid for update;
  if not found then raise exception 'Part not found.'; end if;
  select * into c from public.item_catalog where id = i.item_id;
  if c.kind <> 'part' then raise exception '% is not a car part.', c.name; end if;
  if not (i.location = 'garage' or (i.location = 'trunk' and i.car_id = p_car)) then
    raise exception 'Put the part on your garage shelves first.';
  end if;
  if c.fit <> 'diy' then raise exception '% has to be fitted by a mechanic at the Repair Shop.', c.name; end if;
  select asp into a from public.item_car_specs where glb = g; a := coalesce(a, 'NA');
  if c.fits = 'turbo' and a <> 'T' then raise exception '% only fits turbo cars.', c.name; end if;
  if c.fits = 'na' and a <> 'NA' then raise exception '% only fits naturally aspirated cars.', c.name; end if;
  if c.slot = 'tyres' and i.size is distinct from coalesce((select s.rim from public.item_car_specs s where s.glb = g), 17) then
    raise exception 'These tyres are R% and this car needs R%.', coalesce(i.size::text, '?'),
      coalesce((select s.rim from public.item_car_specs s where s.glb = g), 17);
  end if;
  if c.effects ? 'needs' and exists (select 1 from jsonb_array_elements_text(c.effects->'needs') x(sl)
       where not exists (select 1 from public.car_parts p where p.car_id = p_car and p.slot = x.sl)) then
    raise exception '% needs an upgraded intake and exhaust fitted first.', c.name;
  end if;
  select p.item into old_ from public.car_parts p where p.car_id = p_car and p.slot = c.slot for update;
  if old_ is not null then
    if (select ci.fit from public.items oi join public.item_catalog ci on ci.id = oi.item_id where oi.id = old_) <> 'diy' then
      raise exception 'The part in that slot has to be taken off by a mechanic.';
    end if;
    delete from public.car_parts where car_id = p_car and slot = c.slot;
    nd := i.location;
    update public.items set location = nd, car_id = case when nd = 'trunk' then p_car else null end, updated_at = now() where id = old_;
    insert into public.item_ledger (user_id, item, item_id, qty, action, from_loc, to_loc, car_id)
    select uid, old_, item_id, 1, 'remove', 'installed', nd, p_car from public.items where id = old_;
  end if;
  update public.items set location = 'installed', car_id = p_car, updated_at = now() where id = i.id;
  insert into public.car_parts (car_id, slot, item) values (p_car, c.slot, i.id);
  insert into public.car_usage (car_id) values (p_car) on conflict (car_id) do nothing;
  insert into public.item_ledger (user_id, item, item_id, qty, action, from_loc, to_loc, car_id)
  values (uid, i.id, i.item_id, 1, 'fit', i.location, 'installed', p_car);
  return public.car_tune(p_car);
end $$;

-- DIY: take a bolt-on part off; it goes to the garage shelves (or the car's trunk when the shelves are full)
create function public.remove_part(p_car uuid, p_slot text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.items_me();
  pid uuid; c public.item_catalog; nd text;
begin
  perform public.items_rate(uid);
  perform public.items_car(uid, p_car);
  if (select garage from public.player_storage where user_id = uid) = 0 then
    raise exception 'You need a home with a garage to work on your car.';
  end if;
  perform public.items_place(uid, array['home'], 'Go home: parts are taken off in your home garage.');
  if not exists (select 1 from public.items where owner = uid and item_id = 'toolbox' and location in ('garage','trunk')) then
    raise exception 'You need a basic toolbox (Auto Parts store) in your garage or trunk.';
  end if;
  select p.item into pid from public.car_parts p where p.car_id = p_car and p.slot = p_slot for update;
  if pid is null then raise exception 'That slot has the stock part.'; end if;
  select ci.* into c from public.items i join public.item_catalog ci on ci.id = i.item_id where i.id = pid;
  if c.fit <> 'diy' then raise exception '% has to be taken off by a mechanic.', c.name; end if;
  if public.items_used(uid, 'garage', null) < public.items_cap(uid, 'garage', null) then nd := 'garage';
  elsif public.items_used(uid, 'trunk', p_car) < 6 then nd := 'trunk';
  else raise exception 'No room on your garage shelves or in the trunk.'; end if;
  delete from public.car_parts where car_id = p_car and slot = p_slot;
  update public.items set location = nd, car_id = case when nd = 'trunk' then p_car else null end, updated_at = now() where id = pid;
  insert into public.item_ledger (user_id, item, item_id, qty, action, from_loc, to_loc, car_id)
  values (uid, pid, c.id, 1, 'remove', 'installed', nd, p_car);
  return public.car_tune(p_car);
end $$;

-- home service: engine oil (halves engine-part wear for 1,000 km), service kit (+50% on a fitted bolt-on part,
-- not tyres), nitrous refill (+1 shot, max 3). The consumable is in the garage or this car's trunk.
create function public.use_on_car(p_item uuid, p_car uuid, p_slot text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.items_me();
  i public.items; c public.item_catalog; pid uuid; pc public.item_catalog; pi_ public.items;
begin
  perform public.items_rate(uid);
  perform public.items_car(uid, p_car);
  if (select garage from public.player_storage where user_id = uid) = 0 then raise exception 'Do this in your home garage.'; end if;
  perform public.items_place(uid, array['home'], 'Go home: car care is done in your home garage.');
  select * into i from public.items where id = p_item and owner = uid for update;
  if not found then raise exception 'Item not found.'; end if;
  if not (i.location = 'garage' or (i.location = 'trunk' and i.car_id = p_car)) then raise exception 'Put it on your garage shelves first.'; end if;
  select * into c from public.item_catalog where id = i.item_id;
  if c.effects ? 'oil_km' then
    insert into public.car_usage (car_id) values (p_car) on conflict (car_id) do nothing;
    update public.car_usage set oil_km_left = (c.effects->>'oil_km')::numeric where car_id = p_car;
  elsif c.effects ? 'service' or c.effects ? 'refill' then
    select p.item into pid from public.car_parts p where p.car_id = p_car and p.slot = case when c.effects ? 'refill' then 'nitrous' else p_slot end;
    if pid is null then raise exception '%', case when c.effects ? 'refill' then 'This car has no nitrous kit.' else 'That slot has the stock part.' end; end if;
    select * into pi_ from public.items where id = pid for update;
    select * into pc from public.item_catalog where id = pi_.item_id;
    if c.effects ? 'refill' then
      if pi_.uses >= 3 then raise exception 'The nitrous bottle is full (3 shots).'; end if;
      update public.items set uses = uses + 1, updated_at = now() where id = pid;
    else
      if pc.fit <> 'diy' or pc.slot = 'tyres' then raise exception '% can''t be serviced at home (tyres are replaced, mechanic parts are repaired at the Repair Shop).', pc.name; end if;
      if pi_.condition >= 100 then raise exception '% is already at 100%%.', pc.name; end if;
      update public.items set condition = least(100, condition + (c.effects->>'service')::numeric), updated_at = now() where id = pid;
    end if;
  else
    raise exception 'You can''t use % on a car.', c.name;
  end if;
  perform public.items_take_one(i.id);
  insert into public.item_ledger (user_id, item, item_id, qty, action, from_loc, car_id, note)
  values (uid, i.id, i.item_id, 1, 'service', i.location, p_car, p_slot);
  return public.car_tune(p_car);
end $$;

-- Repair Shop, NPC mechanic (phase 1 fallback; phase 2 work orders let a player mechanic do it): a fitted part back to
-- 100% for 30% of its price + labour (its labour hours, at least 0.25 h) at 90 TC/h. Tyres can't be repaired.
create function public.repair_part_npc(p_car uuid, p_slot text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.items_me();
  pid uuid; i public.items; c public.item_catalog; cost bigint; bal bigint;
begin
  perform public.items_rate(uid);
  perform public.items_car(uid, p_car);
  perform public.items_place(uid, array['oficina'], 'Bring the car to the Repair Shop for repairs.');
  select p.item into pid from public.car_parts p where p.car_id = p_car and p.slot = p_slot;
  if pid is null then raise exception 'That slot has the stock part (stock parts don''t wear).'; end if;
  select * into i from public.items where id = pid for update;
  select * into c from public.item_catalog where id = i.item_id;
  if c.slot = 'tyres' then raise exception 'Tyres can''t be repaired, only replaced.'; end if;
  if i.condition >= 100 then raise exception '% is already at 100%%.', c.name; end if;
  cost := ceil(c.price_tc * 0.3 + greatest(c.labour_h, 0.25) * 90);
  bal := public.items_pay(uid, cost, 'service', 'repair:' || c.id);
  update public.items set condition = 100, updated_at = now() where id = pid;
  insert into public.item_ledger (user_id, item, item_id, qty, action, car_id, tc, note)
  values (uid, pid, c.id, 1, 'repair', p_car, -cost, 'npc');
  return jsonb_build_object('paid', cost, 'balance', bal, 'tune', public.car_tune(p_car));
end $$;

-- Driving and drag runs wear the fitted parts (never time offline). Server caps: per call at most 50 km and what
-- 250 km/h allows since the last call, at most 10 runs and one per 15 s; per Lisbon day 600 km and 120 runs.
-- Wear: -1% per 150 km, -0.5% per run, nitrous -1% per shot; tyres x3, drag radials x5 (catalog wear_mult);
-- a fresh oil change halves the wear of engine parts (intake, exhaust, ecu, turbo, nitrous) for 1,000 km.
create function public.record_drive(p_car uuid, p_km real, p_runs int, p_shots int default 0) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.items_me();
  u public.car_usage; today date := (now() at time zone 'Europe/Lisbon')::date;
  el numeric; v_km numeric; v_runs int; v_shots int; ekm numeric; eruns numeric; nk_id uuid; nk_uses int := 0; r record; w numeric;
begin
  perform public.items_car(uid, p_car);
  insert into public.car_usage (car_id) values (p_car) on conflict (car_id) do nothing;
  select * into u from public.car_usage where car_id = p_car for update;
  if u.day is distinct from today then u.day_km := 0; u.day_runs := 0; end if;
  el := least(3600, greatest(0, extract(epoch from now() - coalesce(u.last_drive_at, now() - interval '2 minutes'))));
  v_km := case when p_km is null or p_km = 'NaN'::real or p_km in ('Infinity'::real, '-Infinity'::real) then 0 else greatest(0, p_km::numeric) end;
  v_km := round(least(v_km, 50, el / 3600 * 250, greatest(0, 600 - u.day_km)), 2);
  v_runs := least(greatest(coalesce(p_runs, 0), 0), 10, floor(el / 15)::int, greatest(0, 120 - u.day_runs));
  select i.id, i.uses into nk_id, nk_uses from public.car_parts p join public.items i on i.id = p.item where p.car_id = p_car and p.slot = 'nitrous';
  v_shots := least(greatest(coalesce(p_shots, 0), 0), v_runs, coalesce(nk_uses, 0));
  if v_km = 0 and v_runs = 0 then
    return jsonb_build_object('km', 0, 'runs', 0, 'shots', 0);
  end if;
  ekm := v_km - 0.5 * least(v_km, u.oil_km_left);
  eruns := case when u.oil_km_left > 0 then v_runs * 0.5 else v_runs end;
  for r in select i.id, p.slot, c.wear_mult from public.car_parts p join public.items i on i.id = p.item
           join public.item_catalog c on c.id = i.item_id where p.car_id = p_car for update of i loop
    if r.slot in ('intake','exhaust','ecu','turbo','nitrous') then w := ekm / 150 + eruns * 0.5;
    else w := v_km / 150 + v_runs * 0.5; end if;
    w := w * r.wear_mult + case when r.slot = 'nitrous' then v_shots else 0 end;
    update public.items set condition = greatest(0, condition - w), updated_at = now() where id = r.id;
  end loop;
  if v_shots > 0 then update public.items set uses = uses - v_shots where id = nk_id; end if;
  update public.car_usage set km = km + v_km, runs = runs + v_runs,
    oil_km_left = greatest(0, oil_km_left - v_km), last_drive_at = now(), day = today,
    day_km = u.day_km + v_km, day_runs = u.day_runs + v_runs
   where car_id = p_car;
  return jsonb_build_object('km', v_km, 'runs', v_runs, 'shots', v_shots);
end $$;

-- ------------------------------------------------------------------------------------------------ grants
revoke all on function public.items_me(), public.items_rate(uuid), public.items_loc_ok(text, text), public.items_loc_name(text),
  public.items_cap(uuid, text, uuid), public.items_used(uuid, text, uuid), public.items_add(uuid, text, int, text, uuid),
  public.items_take_one(uuid), public.items_pay(uuid, bigint, text, text), public.items_car(uuid, uuid), public.items_cond_k(numeric),
  public.needs_accrue(uuid, int), public.needs_json(uuid), public.needs_shift_gate(uuid, boolean), public.items_salary_gate(),
  public.items_position_tick(), public.items_starter(uuid), public.items_new_profile(), public.items_car_gone(),
  public.items_set_home(uuid, int, int, int), public.items_place(uuid, text[], text)
  from public, anon, authenticated;
revoke all on function public.car_tune(uuid), public.my_items(), public.tick_needs(), public.buy_item(text, int, text, uuid, uuid),
  public.move_item(uuid, text, uuid, int), public.consume_item(uuid), public.fit_part_diy(uuid, uuid), public.remove_part(uuid, text),
  public.use_on_car(uuid, uuid, text), public.repair_part_npc(uuid, text), public.record_drive(uuid, real, int, int)
  from public, anon;
grant execute on function public.car_tune(uuid), public.my_items(), public.tick_needs(), public.buy_item(text, int, text, uuid, uuid),
  public.move_item(uuid, text, uuid, int), public.consume_item(uuid), public.fit_part_diy(uuid, uuid), public.remove_part(uuid, text),
  public.use_on_car(uuid, uuid, text), public.repair_part_npc(uuid, text), public.record_drive(uuid, real, int, int)
  to authenticated;
