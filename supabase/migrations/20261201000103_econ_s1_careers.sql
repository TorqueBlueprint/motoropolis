-- Motoropolis Online - Season 1 economy (4/4): S1 salaries, the career ladder, the new claim_salary, the daily sweep.
-- Junior pay (draft section 3.1): family A skilled trades 120-130 TC, B operators & drivers 100-110 TC,
-- C service & retail 85-90 TC a day. Ladder per business (section 3.2): Junior x1, Senior x1.6, Manager x2.6,
-- CEO x4.5 of the family base (A 125, B 105, C 90), rounded to 5 TC:
--   A 125 / 200 / 325 / 560   B 105 / 170 / 275 / 470   C 90 / 145 / 235 / 405
-- Promotion: days worked in the business (10 / 35 / 70) + a free seat at the next tier; tried automatically
-- at every salary claim. Seats per business: Senior 60% of its junior seats, Manager 15%, CEO 1.
-- XP is counted (100 per worked day) for later phases; it is not a requirement yet.
-- Approved rule: a Manager or CEO who misses 3 Lisbon days in a row loses the post (back to Senior if a seat is
-- free, else a junior job of the same business, else unemployed); checked by a daily job and at the claim.

-- ------------------------------------------------------------------ families and S1 junior pay
alter table public.job_catalog add column if not exists family text check (family is null or family in ('A','B','C'));
alter table public.job_catalog add column if not exists min_days int not null default 0 check (min_days >= 0);

update public.job_catalog j set family = v.family, daily_salary = v.pay
from (values
  ('oficina.mechanic',   'A', 130), ('inspecao.inspector', 'A', 125), ('reboques.driver', 'A', 125), ('stand.salesman', 'A', 120),
  ('pneus.technician',   'B', 110), ('fabrica.assembly',   'B', 105), ('taxi.driver',     'B', 105), ('bus.driver',     'B', 105),
  ('pecas.warehouse',    'B', 100), ('sucata.crusher',     'B', 100),
  ('lavagem.attendant',  'C',  90), ('bomba.fuel',         'C',  90), ('bomba.cashier',   'C',  90), ('market.cashier', 'C',  90),
  ('sanit.collector',    'C',  90), ('parque.attendant',   'C',  85), ('news.vendor',     'C',  85)
) as v(code, family, pay)
where j.code = v.code;

-- ------------------------------------------------------------------ tiers 2-4 per business
with fam(family, t2, t3, t4) as (values ('A', 200, 325, 560), ('B', 170, 275, 470), ('C', 145, 235, 405)),
titles(business, t2, t3, t4) as (values
  ('oficina',  'Senior Mechanic',     'Workshop Manager',    'Workshop CEO'),
  ('stand',    'Senior Salesman',     'Sales Manager',       'Dealership CEO'),
  ('inspecao', 'Senior Inspector',    'Test Centre Manager', 'Inspection CEO'),
  ('reboques', 'Dispatcher',          'Fleet Manager',       'Towing CEO'),
  ('pneus',    'Senior Tire Tech',    'Tire Shop Manager',   'Tire Shop CEO'),
  ('fabrica',  'Line Lead',           'Plant Manager',       'Factory CEO'),
  ('taxi',     'Senior Driver',       'Taxi Dispatcher',     'Taxi Company CEO'),
  ('bus',      'Senior Driver',       'Depot Manager',       'Transit CEO'),
  ('pecas',    'Parts Van Driver',    'Warehouse Manager',   'Parts CEO'),
  ('sucata',   'Yard Lead',           'Yard Manager',        'Scrapyard CEO'),
  ('lavagem',  'Detailer',            'Car Wash Manager',    'Car Wash CEO'),
  ('bomba',    'Shift Lead',          'Station Manager',     'Fuel Station CEO'),
  ('market',   'Shift Supervisor',    'Store Manager',       'Supermarket CEO'),
  ('sanit',    'Garbage Truck Driver','Route Manager',       'Sanitation Director'),
  ('parque',   'Senior Attendant',    'Car Park Manager',    'Parking CEO'),
  ('news',     'Reporter',            'Editor',              'Editor-in-Chief')),
biz as (select business, min(family) as family, sum(seats) as seats from public.job_catalog where tier = 1 group by business)
insert into public.job_catalog (code, business, title, tier, daily_salary, seats, family, min_days)
select b.business || x.suffix, b.business, x.title, x.tier, x.pay, x.seats, b.family, x.days
from biz b join fam f on f.family = b.family join titles t on t.business = b.business
cross join lateral (values
  ('.senior',  t.t2, 2, f.t2, ceil(b.seats * 0.60)::int, 10),
  ('.manager', t.t3, 3, f.t3, ceil(b.seats * 0.15)::int, 35),
  ('.ceo',     t.t4, 4, f.t4, 1,                         70)) as x(suffix, title, tier, pay, seats, days)
on conflict (code) do update set title = excluded.title, daily_salary = excluded.daily_salary, seats = excluded.seats,
  family = excluded.family, min_days = excluded.min_days;

-- ------------------------------------------------------------------ career progress on the employment row
alter table public.employment add column if not exists days_worked int not null default 0 check (days_worked >= 0);
alter table public.employment add column if not exists xp int not null default 0 check (xp >= 0);
alter table public.employment add column if not exists last_claim date;
alter table public.employment add column if not exists tier_since timestamptz not null default now();
update public.employment e set
  days_worked = (select count(*) from public.salary_claims c where c.user_id = e.user_id and c.day >= (e.since at time zone 'Europe/Lisbon')::date),
  last_claim  = (select max(day) from public.salary_claims c where c.user_id = e.user_id and c.day >= (e.since at time zone 'Europe/Lisbon')::date);
update public.employment set xp = days_worked * 100;

-- the next free post up the ladder, if the player has the days for it
create or replace function public.career_promote(p_uid uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  e public.employment;
  cur public.job_catalog;
  nxt public.job_catalog;
begin
  select * into e from public.employment where user_id = p_uid for update;
  if not found then return null; end if;
  select * into cur from public.job_catalog where code = e.job_code;
  if cur.tier >= 4 then return null; end if;
  select * into nxt from public.job_catalog
   where business = cur.business and tier = cur.tier + 1 and e.days_worked >= min_days
   order by daily_salary desc limit 1 for update;           -- serialises promotions per post
  if not found or nxt.taken >= nxt.seats then return null; end if;
  update public.employment set job_code = nxt.code, tier_since = now() where user_id = p_uid;
  insert into public.econ_events (user_id, kind, detail)
  values (p_uid, 'promoted', jsonb_build_object('from', cur.code, 'to', nxt.code, 'title', nxt.title, 'tier', nxt.tier, 'pay', nxt.daily_salary));
  return jsonb_build_object('code', nxt.code, 'title', nxt.title, 'tier', nxt.tier, 'pay', nxt.daily_salary);
end $$;

-- a Manager/CEO who missed too many days: down to Senior, else a junior job of the business, else unemployed
create or replace function public.career_demote(p_uid uuid, p_missed int) returns void
language plpgsql security definer set search_path = '' as $$
declare
  e public.employment;
  cur public.job_catalog;
  dst public.job_catalog;
begin
  select * into e from public.employment where user_id = p_uid for update;
  if not found then return; end if;
  select * into cur from public.job_catalog where code = e.job_code;
  if cur.tier < 3 then return; end if;
  select * into dst from public.job_catalog
   where business = cur.business and tier in (1, 2) and taken < seats
   order by tier desc, daily_salary desc limit 1 for update;
  if found then
    update public.employment set job_code = dst.code, tier_since = now() where user_id = p_uid;
    insert into public.econ_events (user_id, kind, detail)
    values (p_uid, 'demoted', jsonb_build_object('from', cur.code, 'from_title', cur.title, 'to', dst.code, 'title', dst.title, 'missed_days', p_missed));
  else
    delete from public.employment where user_id = p_uid;
    insert into public.econ_events (user_id, kind, detail)
    values (p_uid, 'job_lost', jsonb_build_object('from', cur.code, 'from_title', cur.title, 'missed_days', p_missed));
  end if;
end $$;

-- once per Lisbon calendar day (salary_claims primary key). Pays the post's salary, counts the day, tries a
-- promotion, then collects the rent due.
create or replace function public.claim_salary() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  today date := (now() at time zone 'Europe/Lisbon')::date;
  e public.employment;
  j public.job_catalog;
  missed int;
  promo jsonb;
  rent jsonb;
  bal bigint;
begin
  if uid is null then raise exception 'not signed in'; end if;
  perform 1 from public.wallets where user_id = uid for update;
  select * into e from public.employment where user_id = uid for update;
  if not found then raise exception 'you need a job to collect a salary'; end if;
  select * into j from public.job_catalog where code = e.job_code;
  -- the 3-missed-days rule, in case the daily job has not run yet
  missed := case when e.last_claim is null then 0 else today - e.last_claim - 1 end;
  if j.tier >= 3 and missed >= public.econ_num('mgr_missed_days')::int then
    perform public.career_demote(uid, missed);
    select * into e from public.employment where user_id = uid;
    if not found then   -- no seat left in the business: the post is gone (returned, not raised, so it is kept)
      select balance into bal from public.wallets where user_id = uid;
      return jsonb_build_object('amount', 0, 'lost_job', true, 'missed_days', missed, 'balance', bal, 'day', today);
    end if;
    select * into j from public.job_catalog where code = e.job_code;
  end if;
  begin
    insert into public.salary_claims (user_id, day) values (uid, today);
  exception when unique_violation then
    raise exception 'salary already collected today';
  end;
  insert into public.ledger (user_id, amount, kind, ref) values (uid, j.daily_salary, 'salary', j.code || ':' || today);
  update public.employment set days_worked = days_worked + 1, xp = xp + 100, last_claim = today where user_id = uid;
  promo := public.career_promote(uid);
  rent := public.rent_collect(uid, today);
  if (rent->>'owed_days')::int > 0 then
    insert into public.econ_events (user_id, kind, detail) values (uid, 'rent_owed', rent);
  end if;
  select balance into bal from public.wallets where user_id = uid;
  return jsonb_build_object('amount', j.daily_salary, 'job', j.code, 'title', j.title, 'tier', j.tier,
    'days_worked', e.days_worked + 1, 'promoted', promo, 'rent', rent, 'balance', bal, 'day', today,
    'next_at', ((today + 1)::timestamp at time zone 'Europe/Lisbon'));
end $$;

-- daily job: managers/CEOs who missed 3 days lose the post; rent from players who did not play; evictions
create or replace function public.econ_daily() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  today date := (now() at time zone 'Europe/Lisbon')::date;
  lim int := public.econ_num('mgr_missed_days')::int;
  r record;
  n int := 0;
  ev int;
begin
  for r in
    select e.user_id, today - coalesce(e.last_claim, (e.tier_since at time zone 'Europe/Lisbon')::date) - 1 as missed
      from public.employment e join public.job_catalog j on j.code = e.job_code
     where j.tier >= 3
       and today - coalesce(e.last_claim, (e.tier_since at time zone 'Europe/Lisbon')::date) - 1 >= lim
  loop
    perform public.career_demote(r.user_id, r.missed);
    n := n + 1;
  end loop;
  ev := public.rent_sweep();
  return jsonb_build_object('demoted', n, 'evicted', ev);
end $$;

revoke all on function public.career_promote(uuid), public.career_demote(uuid, int), public.econ_daily() from public, anon, authenticated;
revoke all on function public.claim_salary() from public, anon;
grant execute on function public.claim_salary() to authenticated;

-- 00:10 Lisbon in winter (UTC+0) / 01:10 in summer
select cron.schedule('motoropolis-econ-daily', '10 0 * * *', 'select public.econ_daily()');
