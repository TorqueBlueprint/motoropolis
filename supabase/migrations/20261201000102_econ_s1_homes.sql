-- Motoropolis Online - Season 1 economy (3/4): homes. Every player always has exactly one home (owner decision):
--  * New and existing players get the STARTER ROOM: 10 TC rent per played day, no deposit, 1 garage slot,
--    fridge 6, garage shelves 10, wardrobe 10. It cannot be bought; a player is never homeless.
--  * Rent a bigger home: move-in = refundable deposit (7 days of rent) + today's rent. Buy: the S1 price; selling a home
--    back to the city pays 70% of the price paid. Moving between homes in one step: the old deposit comes back, or the
--    old owned home is sold to the city (70%), inside the same transaction.
--  * Rent is charged ONLY on played days: when the player collects the day's salary (claim_salary, next file) or rents a
--    home that day. Days without playing cost nothing. A played day whose rent the wallet cannot cover is owed;
--    14 owed played days = eviction back to the starter room (deposit kept, debt cleared).
--  * A car needs a garage slot at home. Moving to a smaller garage by choice is refused while the cars would not fit.
--    On eviction (not a choice) the dealer buys back the cars that do not fit, newest first, at the normal buy-back
--    price, and the money goes to the player (simplest rule: no impound, no fees, nothing lost but the dealer margin).
--  * Item storage (wip-items): whenever the home changes, public.items_set_home(user, fridge, garage, wardrobe) is
--    called if that function exists, so the two branches can be applied in any order.

create table if not exists public.player_homes (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  house_code text not null references public.house_catalog(code),
  tenure text not null check (tenure in ('rent','own')),
  since timestamptz not null default now(),
  deposit int not null default 0 check (deposit >= 0),      -- rent: refundable deposit held by the landlord
  price_paid int not null default 0 check (price_paid >= 0),-- own: what the player paid
  owed_days int not null default 0 check (owed_days >= 0),  -- rent: played days not paid yet
  last_rent_day date                                         -- rent: last played Lisbon day already counted
);
alter table public.player_homes enable row level security;
drop policy if exists player_homes_select_own on public.player_homes;
create policy player_homes_select_own on public.player_homes for select to authenticated using (user_id = (select auth.uid()));
revoke all on public.player_homes from anon, authenticated;
grant select on public.player_homes to authenticated;

create or replace function public.starter_home() returns text
language sql stable security definer set search_path = '' as $$
  select code from public.house_catalog where starter limit 1
$$;

-- hand the home's storage sizes to the items branch, if it is installed
create or replace function public.home_sync_storage(p_uid uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare h public.house_catalog;
begin
  if to_regprocedure('public.items_set_home(uuid,integer,integer,integer)') is null then return; end if;
  select hc.* into h from public.player_homes ph join public.house_catalog hc on hc.code = ph.house_code where ph.user_id = p_uid;
  if not found then return; end if;
  execute 'select public.items_set_home($1, $2, $3, $4)' using p_uid, h.fridge, h.shelves, h.wardrobe;
end $$;

-- set the player's one home (replaces the old row; the caller settles the old home first)
create or replace function public.home_set(p_uid uuid, p_code text, p_tenure text, p_deposit int, p_price int, p_rent_day date)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.player_homes as ph (user_id, house_code, tenure, deposit, price_paid, owed_days, last_rent_day, since)
  values (p_uid, p_code, p_tenure, p_deposit, p_price, 0, p_rent_day, now())
  on conflict (user_id) do update set house_code = excluded.house_code, tenure = excluded.tenure, deposit = excluded.deposit,
    price_paid = excluded.price_paid, owed_days = 0, last_rent_day = excluded.last_rent_day, since = now();
  perform public.home_sync_storage(p_uid);
end $$;

-- every profile gets the starter room (new players by trigger, existing ones by the backfill below)
create or replace function public.home_give_starter(p_uid uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.player_homes where user_id = p_uid) then return; end if;
  perform public.home_set(p_uid, public.starter_home(), 'rent', 0, 0, null);
end $$;
create or replace function public.profiles_starter_home() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public.home_give_starter(new.id);
  return null;
end $$;
drop trigger if exists profiles_starter_home on public.profiles;
create trigger profiles_starter_home after insert on public.profiles for each row execute function public.profiles_starter_home();
do $$
declare r record;
begin
  for r in select id from public.profiles loop perform public.home_give_starter(r.id); end loop;
end $$;

-- leave the current home and return what it gives back: a rented home's deposit (minus rent still owed), an owned
-- home's sale to the city (70%). Ledger rows are written here; the caller then sets the new home.
create or replace function public.home_release(p_uid uuid) returns int
language plpgsql security definer set search_path = '' as $$
declare
  ph public.player_homes;
  rent int;
  back int := 0;
begin
  select * into ph from public.player_homes where user_id = p_uid for update;
  if not found then return 0; end if;
  if ph.tenure = 'rent' then
    select coalesce(rent_day, 0) into rent from public.house_catalog where code = ph.house_code;
    back := greatest(0, ph.deposit - ph.owed_days * rent);
    if back > 0 then insert into public.ledger (user_id, amount, kind, ref) values (p_uid, back, 'refund', 'deposit:' || ph.house_code); end if;
  else
    back := floor(ph.price_paid * public.econ_num('house_buyback'))::int;
    if back > 0 then insert into public.ledger (user_id, amount, kind, ref) values (p_uid, back, 'house_sale', 'home:' || ph.house_code); end if;
  end if;
  return back;
end $$;

-- rent for a played day (called by claim_salary). Counts today once, pays every owed played day the wallet covers,
-- evicts to the starter room after rent_evict_days owed played days. The caller holds the wallet lock.
create or replace function public.rent_collect(p_uid uuid, p_today date) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  ph public.player_homes;
  h public.house_catalog;
  bal bigint;
  pay int;
  owed int;
  sold int;
begin
  perform public.home_give_starter(p_uid);
  perform public.home_sync_storage(p_uid);   -- self-healing if the items branch was installed after this one
  select * into ph from public.player_homes where user_id = p_uid for update;
  select * into h from public.house_catalog where code = ph.house_code;
  if ph.tenure <> 'rent' or coalesce(h.rent_day, 0) = 0 then return jsonb_build_object('rent_days', 0, 'rent_paid', 0, 'owed_days', 0); end if;
  owed := ph.owed_days + case when ph.last_rent_day is null or ph.last_rent_day < p_today then 1 else 0 end;
  select balance into bal from public.wallets where user_id = p_uid;
  pay := least(owed, (bal / h.rent_day)::int);
  if pay > 0 then
    insert into public.ledger (user_id, amount, kind, ref)
    values (p_uid, -(pay * h.rent_day), 'rent', h.code || ':' || p_today || ':' || pay || 'd');
  end if;
  owed := owed - pay;
  update public.player_homes set owed_days = owed, last_rent_day = p_today where user_id = p_uid;
  if owed >= public.econ_num('rent_evict_days')::int then
    insert into public.econ_events (user_id, kind, detail)
    values (p_uid, 'evicted', jsonb_build_object('home', h.code, 'owed_days', owed, 'deposit_kept', ph.deposit));
    perform public.home_set(p_uid, public.starter_home(), 'rent', 0, 0, p_today);   -- deposit kept, debt cleared
    sold := public.cars_force_sell(p_uid, public.car_limit(p_uid));
    return jsonb_build_object('rent_days', pay, 'rent_paid', pay * h.rent_day, 'owed_days', 0, 'evicted', true, 'cars_sold', sold);
  end if;
  return jsonb_build_object('rent_days', pay, 'rent_paid', pay * h.rent_day, 'owed_days', owed);
end $$;

-- refuse a move by choice to a garage that is too small for the player's cars
create or replace function public.home_check_cars(p_uid uuid, p_code text) returns void
language plpgsql security definer set search_path = '' as $$
declare n int; slots int;
begin
  select count(*) into n from public.player_cars where owner = p_uid;
  select garage_slots into slots from public.house_catalog where code = p_code;
  if n > slots then
    raise exception 'your % cars do not fit in a % car garage: sell % car(s) first', n, slots, n - slots;
  end if;
end $$;

create or replace function public.rent_house(p_code text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  today date := (now() at time zone 'Europe/Lisbon')::date;
  h public.house_catalog;
  cur public.player_homes;
  bal bigint;
  dep int;
  back int;
begin
  if uid is null then raise exception 'not signed in'; end if;
  perform 1 from public.wallets where user_id = uid for update;
  select * into h from public.house_catalog where code = p_code;
  if not found then raise exception 'unknown home'; end if;
  if h.rent_day is null then raise exception 'this home is not for rent'; end if;
  perform public.home_give_starter(uid);
  select * into cur from public.player_homes where user_id = uid;
  if cur.house_code = h.code then raise exception 'you already live here'; end if;
  perform public.home_check_cars(uid, h.code);
  dep := case when h.starter then 0 else h.rent_day * public.econ_num('rent_deposit_days')::int end;
  back := public.home_release(uid);
  select balance into bal from public.wallets where user_id = uid;
  if bal < dep + h.rent_day then
    raise exception 'not enough TC: moving in costs % TC (deposit % TC + today % TC), you have % TC', dep + h.rent_day, dep, h.rent_day, bal;
  end if;
  perform public.home_set(uid, h.code, 'rent', dep, 0, today);
  if dep > 0 then insert into public.ledger (user_id, amount, kind, ref) values (uid, -dep, 'deposit', 'deposit:' || h.code); end if;
  if h.rent_day > 0 then insert into public.ledger (user_id, amount, kind, ref) values (uid, -h.rent_day, 'rent', h.code || ':' || today || ':1d'); end if;
  select balance into bal from public.wallets where user_id = uid;
  return jsonb_build_object('home', h.code, 'tenure', 'rent', 'deposit', dep, 'rent', h.rent_day, 'back', back, 'balance', bal);
end $$;

create or replace function public.buy_house(p_code text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  h public.house_catalog;
  cur public.player_homes;
  bal bigint;
  back int;
begin
  if uid is null then raise exception 'not signed in'; end if;
  perform 1 from public.wallets where user_id = uid for update;
  select * into h from public.house_catalog where code = p_code;
  if not found then raise exception 'unknown home'; end if;
  if h.buy_price is null then raise exception 'this home is not for sale'; end if;
  perform public.home_give_starter(uid);
  select * into cur from public.player_homes where user_id = uid;
  if cur.house_code = h.code and cur.tenure = 'own' then raise exception 'you already own this home'; end if;
  perform public.home_check_cars(uid, h.code);
  back := public.home_release(uid);
  select balance into bal from public.wallets where user_id = uid;
  if bal < h.buy_price then
    raise exception 'not enough TC: this home costs % TC, you have % TC', h.buy_price, bal;
  end if;
  perform public.home_set(uid, h.code, 'own', 0, h.buy_price, null);
  insert into public.ledger (user_id, amount, kind, ref) values (uid, -h.buy_price, 'house', 'home:' || h.code);
  select balance into bal from public.wallets where user_id = uid;
  return jsonb_build_object('home', h.code, 'tenure', 'own', 'price', h.buy_price, 'back', back, 'balance', bal);
end $$;

-- move back to the starter room: a rented home's deposit comes back (minus owed rent), an owned home is sold (70%)
create or replace function public.leave_home() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  cur public.player_homes;
  st text := public.starter_home();
  back int;
  bal bigint;
begin
  if uid is null then raise exception 'not signed in'; end if;
  perform 1 from public.wallets where user_id = uid for update;
  perform public.home_give_starter(uid);
  select * into cur from public.player_homes where user_id = uid;
  if cur.house_code = st then raise exception 'you already live in the starter room'; end if;
  perform public.home_check_cars(uid, st);
  back := public.home_release(uid);
  perform public.home_set(uid, st, 'rent', 0, 0, (now() at time zone 'Europe/Lisbon')::date);
  select balance into bal from public.wallets where user_id = uid;
  return jsonb_build_object('back', back, 'tenure', cur.tenure, 'balance', bal);
end $$;

-- the same move for an owned home, kept as its own name for the UI
create or replace function public.sell_house() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare cur public.player_homes;
begin
  select * into cur from public.player_homes where user_id = auth.uid();
  if not found or cur.tenure <> 'own' then raise exception 'you do not own a home'; end if;
  return public.leave_home();
end $$;

revoke all on function public.starter_home(), public.home_sync_storage(uuid), public.home_set(uuid, text, text, int, int, date),
  public.home_give_starter(uuid), public.profiles_starter_home(), public.home_release(uuid), public.rent_collect(uuid, date),
  public.home_check_cars(uuid, text), public.rent_house(text), public.buy_house(text), public.leave_home(), public.sell_house()
  from public, anon, authenticated;
grant execute on function public.rent_house(text), public.buy_house(text), public.leave_home(), public.sell_house() to authenticated;
