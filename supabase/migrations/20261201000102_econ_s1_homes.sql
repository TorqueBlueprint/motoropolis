-- Motoropolis Online - Season 1 economy (3/4): homes. Rent or buy one home at a time (draft section 7.1).
-- Rent: move-in pays a refundable deposit (7 days of rent) + today's rent. After that rent is due for every Lisbon
-- day and is collected when the player collects their salary (claim_salary, next file), also for the days they did
-- not play, as far as the wallet allows. Days that could not be paid stay owed; 14 owed days = eviction (deposit
-- kept). Moving out refunds the deposit minus any rent still owed.
-- Buy: the S1 buy price (10% of real); no rent; selling back to the city pays 70% of the price paid.
-- The home's garage slots (+ 1 street spot) decide how many cars the player may own.

create table if not exists public.player_homes (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  house_code text not null references public.house_catalog(code),
  tenure text not null check (tenure in ('rent','own')),
  since timestamptz not null default now(),
  deposit int not null default 0 check (deposit >= 0),      -- rent: refundable deposit held by the landlord
  paid_through date,                                         -- rent: last Lisbon day already paid
  price_paid int not null default 0 check (price_paid >= 0) -- own: what the player paid
);
alter table public.player_homes enable row level security;
drop policy if exists player_homes_select_own on public.player_homes;
create policy player_homes_select_own on public.player_homes for select to authenticated using (user_id = (select auth.uid()));
revoke all on public.player_homes from anon, authenticated;
grant select on public.player_homes to authenticated;

-- collect the rent owed up to p_today, as many whole days as the wallet covers. The caller holds the wallet lock.
create or replace function public.rent_collect(p_uid uuid, p_today date) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  ph public.player_homes;
  rent int;
  bal bigint;
  owed int;
  pay int;
begin
  select * into ph from public.player_homes where user_id = p_uid for update;
  if not found or ph.tenure <> 'rent' then return jsonb_build_object('rent_days', 0, 'rent_paid', 0, 'owed_days', 0); end if;
  select rent_day into rent from public.house_catalog where code = ph.house_code;
  owed := greatest(0, p_today - coalesce(ph.paid_through, p_today - 1));
  if owed = 0 then return jsonb_build_object('rent_days', 0, 'rent_paid', 0, 'owed_days', 0); end if;
  if coalesce(rent, 0) = 0 then
    update public.player_homes set paid_through = p_today where user_id = p_uid;
    return jsonb_build_object('rent_days', owed, 'rent_paid', 0, 'owed_days', 0);
  end if;
  select balance into bal from public.wallets where user_id = p_uid;
  pay := least(owed, (bal / rent)::int);
  if pay > 0 then
    insert into public.ledger (user_id, amount, kind, ref)
    values (p_uid, -(pay * rent), 'rent', ph.house_code || ':' || (ph.paid_through + 1) || '..' || (ph.paid_through + pay));
    update public.player_homes set paid_through = paid_through + pay where user_id = p_uid;
  end if;
  return jsonb_build_object('rent_days', pay, 'rent_paid', pay * rent, 'owed_days', owed - pay);
end $$;

-- end a rental: settle what the wallet can, the rest comes out of the deposit; refund what is left
create or replace function public.rent_end(p_uid uuid, p_today date) returns int
language plpgsql security definer set search_path = '' as $$
declare
  ph public.player_homes;
  rent int;
  owed int;
  refund int;
begin
  perform public.rent_collect(p_uid, p_today);
  select * into ph from public.player_homes where user_id = p_uid for update;
  if not found or ph.tenure <> 'rent' then return 0; end if;
  select coalesce(rent_day, 0) into rent from public.house_catalog where code = ph.house_code;
  owed := greatest(0, p_today - ph.paid_through) * rent;
  refund := greatest(0, ph.deposit - owed);
  delete from public.player_homes where user_id = p_uid;
  if refund > 0 then
    insert into public.ledger (user_id, amount, kind, ref) values (p_uid, refund, 'refund', 'deposit:' || ph.house_code);
  end if;
  return refund;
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
  refund int := 0;
begin
  if uid is null then raise exception 'not signed in'; end if;
  select balance into bal from public.wallets where user_id = uid for update;
  if not found then raise exception 'no wallet'; end if;
  select * into h from public.house_catalog where code = p_code;
  if not found then raise exception 'unknown home'; end if;
  if h.rent_day is null then raise exception 'this home is not for rent'; end if;
  select * into cur from public.player_homes where user_id = uid;
  if found then
    if cur.tenure = 'own' then raise exception 'you own your home: sell it before you rent another one'; end if;
    if cur.house_code = h.code then raise exception 'you already live here'; end if;
  end if;
  dep := h.rent_day * public.econ_num('rent_deposit_days')::int;
  -- a renter moving: the old deposit comes back first (this whole function is one transaction)
  if cur.user_id is not null then
    if bal + cur.deposit < dep + h.rent_day then
      raise exception 'not enough TC: moving in costs % TC (deposit % TC + first day % TC)', dep + h.rent_day, dep, h.rent_day;
    end if;
    refund := public.rent_end(uid, today);
    select balance into bal from public.wallets where user_id = uid;
  end if;
  if bal < dep + h.rent_day then
    raise exception 'not enough TC: moving in costs % TC (deposit % TC + first day % TC), you have % TC', dep + h.rent_day, dep, h.rent_day, bal;
  end if;
  insert into public.player_homes (user_id, house_code, tenure, deposit, paid_through) values (uid, h.code, 'rent', dep, today);
  if dep > 0 then insert into public.ledger (user_id, amount, kind, ref) values (uid, -dep, 'deposit', 'deposit:' || h.code); end if;
  if h.rent_day > 0 then insert into public.ledger (user_id, amount, kind, ref) values (uid, -h.rent_day, 'rent', h.code || ':' || today || '..' || today); end if;
  select balance into bal from public.wallets where user_id = uid;
  return jsonb_build_object('home', h.code, 'tenure', 'rent', 'deposit', dep, 'rent', h.rent_day, 'refund', refund, 'balance', bal);
end $$;

create or replace function public.buy_house(p_code text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  today date := (now() at time zone 'Europe/Lisbon')::date;
  h public.house_catalog;
  cur public.player_homes;
  bal bigint;
  refund int := 0;
begin
  if uid is null then raise exception 'not signed in'; end if;
  select balance into bal from public.wallets where user_id = uid for update;
  if not found then raise exception 'no wallet'; end if;
  select * into h from public.house_catalog where code = p_code;
  if not found then raise exception 'unknown home'; end if;
  if h.buy_price is null then raise exception 'this home is not for sale'; end if;
  select * into cur from public.player_homes where user_id = uid;
  if found then
    if cur.tenure = 'own' then raise exception 'you already own a home: sell it first'; end if;
    if bal + cur.deposit < h.buy_price then
      raise exception 'not enough TC: this home costs % TC', h.buy_price;
    end if;
    refund := public.rent_end(uid, today);
    select balance into bal from public.wallets where user_id = uid;
  end if;
  if bal < h.buy_price then
    raise exception 'not enough TC: this home costs % TC, you have % TC', h.buy_price, bal;
  end if;
  insert into public.player_homes (user_id, house_code, tenure, price_paid) values (uid, h.code, 'own', h.buy_price);
  insert into public.ledger (user_id, amount, kind, ref) values (uid, -h.buy_price, 'house', 'home:' || h.code);
  select balance into bal from public.wallets where user_id = uid;
  return jsonb_build_object('home', h.code, 'tenure', 'own', 'price', h.buy_price, 'refund', refund, 'balance', bal);
end $$;

-- move out of a rented home (deposit back, minus rent still owed)
create or replace function public.leave_home() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  cur public.player_homes;
  refund int;
  bal bigint;
begin
  if uid is null then raise exception 'not signed in'; end if;
  perform 1 from public.wallets where user_id = uid for update;
  select * into cur from public.player_homes where user_id = uid;
  if not found then raise exception 'you have no home'; end if;
  if cur.tenure = 'own' then raise exception 'you own this home: sell it instead'; end if;
  refund := public.rent_end(uid, (now() at time zone 'Europe/Lisbon')::date);
  select balance into bal from public.wallets where user_id = uid;
  return jsonb_build_object('refund', refund, 'balance', bal);
end $$;

-- sell an owned home back to the city
create or replace function public.sell_house() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  cur public.player_homes;
  v int;
  bal bigint;
begin
  if uid is null then raise exception 'not signed in'; end if;
  perform 1 from public.wallets where user_id = uid for update;
  select * into cur from public.player_homes where user_id = uid for update;
  if not found or cur.tenure <> 'own' then raise exception 'you do not own a home'; end if;
  v := floor(cur.price_paid * public.econ_num('house_buyback'))::int;
  delete from public.player_homes where user_id = uid;
  if v > 0 then insert into public.ledger (user_id, amount, kind, ref) values (uid, v, 'house_sale', 'home:' || cur.house_code); end if;
  select balance into bal from public.wallets where user_id = uid;
  return jsonb_build_object('amount', v, 'balance', bal);
end $$;

-- daily: collect rent from everyone who did not play, evict after 14 owed days (deposit kept)
create or replace function public.rent_sweep() returns int
language plpgsql security definer set search_path = '' as $$
declare
  today date := (now() at time zone 'Europe/Lisbon')::date;
  r record;
  n int := 0;
  evict int := public.econ_num('rent_evict_days')::int;
  pt date;
begin
  for r in select user_id from public.player_homes where tenure = 'rent' and paid_through < today loop
    perform 1 from public.wallets where user_id = r.user_id for update;
    perform public.rent_collect(r.user_id, today);
    select paid_through into pt from public.player_homes where user_id = r.user_id;
    if pt is not null and today - pt >= evict then
      insert into public.econ_events (user_id, kind, detail)
      select r.user_id, 'evicted', jsonb_build_object('home', house_code, 'owed_days', today - pt, 'deposit_kept', deposit)
        from public.player_homes where user_id = r.user_id;
      delete from public.player_homes where user_id = r.user_id;
      n := n + 1;
    end if;
  end loop;
  return n;
end $$;

revoke all on function public.rent_collect(uuid, date), public.rent_end(uuid, date), public.rent_sweep(),
  public.rent_house(text), public.buy_house(text), public.leave_home(), public.sell_house() from public, anon, authenticated;
grant execute on function public.rent_house(text), public.buy_house(text), public.leave_home(), public.sell_house() to authenticated;
