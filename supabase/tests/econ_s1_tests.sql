-- tests for the S1 economy migrations (run as postgres; switches to the authenticated role for player calls).
-- Players 1 and 2 exist before the economy migrations (backfill); player 3 signs up after.
\set ON_ERROR_STOP 1
insert into auth.users (id) values ('33333333-3333-4333-8333-333333333333');
create or replace function pg_temp.as_user(u text) returns void language sql as $$ select set_config('request.jwt.claim.sub', u, false) $$;
create or replace function pg_temp.bal(u uuid) returns bigint language sql as $$ select balance from public.wallets where user_id = u $$;
create or replace function pg_temp.check(c boolean, m text) returns void language plpgsql as $$ begin if not coalesce(c, false) then raise exception 'FAIL: %', m; end if; raise notice 'ok: %', m; end $$;
create or replace function pg_temp.today() returns date language sql as $$ select (now() at time zone 'Europe/Lisbon')::date $$;
create or replace function pg_temp.money(u uuid, n int) returns void language sql as $$ insert into public.ledger (user_id, amount, kind, ref) values (u, n, 'adjust', 'test') $$;
create or replace function pg_temp.newday(u uuid) returns void language sql as $$
  delete from public.salary_claims where user_id = u;
  update public.player_homes set last_rent_day = last_rent_day - 1 where user_id = u and last_rent_day is not null;
  update public.employment set last_claim = last_claim - 1 where user_id = u and last_claim is not null $$;
grant execute on all functions in schema pg_temp to authenticated;
\set p1 '11111111-1111-4111-8111-111111111111'
\set p2 '22222222-2222-4222-8222-222222222222'
\set p3 '33333333-3333-4333-8333-333333333333'

-- catalogs
select pg_temp.check((select price from car_catalog where glb='f40') = 95500, 'F40 95,500 TC');
select pg_temp.check((select price from car_catalog where glb='f150raptor') = 8000 and (select sale from car_catalog where glb='f150raptor') = 'new', 'F-150 Raptor 8,000 TC new');
select pg_temp.check((select price from car_catalog where glb='gt12') = 22000 and (select sale from car_catalog where glb='gt12') = 'used', '599 GTB 22,000 TC used');
select pg_temp.check((select price from car_catalog where glb='sedan98') = 700, '323i E46 700 TC');
select pg_temp.check((select count(*) from car_catalog) = 34, '34 catalog cars');
select pg_temp.check((select daily_salary from job_catalog where code='oficina.ceo') = 560, 'Workshop CEO 560');
select pg_temp.check(exists (select 1 from used_lot() where glb='miata' and condition='Rough' and price=780), 'Rough MX-5 780 TC on the lot');

-- every player has the starter room (backfill + new sign-up)
select pg_temp.check((select count(*) from player_homes where house_code='room' and deposit=0) = 3, 'starter room for all 3 players');
select pg_temp.check((select string_agg(kind, ',' order by kind) from (select unnest(array['car','fee','rent','purchase_item','service','labour','market_sale','market_fee']) kind) k
  where pg_get_constraintdef((select oid from pg_constraint where conname='ledger_kind_check')) like '%''' || kind || '''%') = 'car,fee,labour,market_fee,market_sale,purchase_item,rent,service', 'ledger kinds union');
select :'mode' <> 'econ' as items \gset

-- player 1: junior, claims (starter rent 10), buys a car into the 1-slot garage
select pg_temp.as_user(:'p1');
set role authenticated;
select apply_job('oficina.mechanic');
select claim_salary();
reset role;
select pg_temp.check(pg_temp.bal(:'p1') = 120, 'salary 130 - starter rent 10');
\if :items
select pg_temp.check((select fridge from player_storage where user_id=:'p1') = 6 and (select garage from player_storage where user_id=:'p1') = 10
  and (select wardrobe from player_storage where user_id=:'p1') = 10, 'items storage = starter room 6/10/10 (at the latest after the first claim)');
\endif
select pg_temp.money(:'p1', 5000);
set role authenticated;
do $$ begin perform buy_car('f40', 'New', null); raise exception 'should fail'; exception when others then
  if sqlerrm not like '%auction%' then raise; end if; raise notice 'ok: F40 auction only'; end $$;
do $$ begin insert into public.ledger (user_id, amount, kind) values (auth.uid(), 99999, 'adjust'); raise exception 'should fail'; exception when insufficient_privilege then raise notice 'ok: client cannot write ledger'; end $$;
select buy_car('miata', 'Rough', '#ffffff');
do $$ begin perform buy_car('rwd24', 'New', '#2f6fd9'); raise exception 'should fail'; exception when others then
  if sqlerrm not like 'no free garage slot%' then raise; end if; raise notice 'ok: garage full (%)', sqlerrm; end $$;
reset role;
select pg_temp.check(pg_temp.bal(:'p1') = 5120 - 820, 'Rough MX-5 780 + 40 registration');

-- rent only on played days: skip 5 days, claim once -> one day of rent
select pg_temp.newday(:'p1'); select pg_temp.newday(:'p1'); select pg_temp.newday(:'p1'); select pg_temp.newday(:'p1'); select pg_temp.newday(:'p1');
select pg_temp.as_user(:'p1');
set role authenticated; select claim_salary(); reset role;
select pg_temp.check(pg_temp.bal(:'p1') = 4300 + 120, 'after 5 days away: one day of rent only');

-- move to a 2-car flat: deposit 7 x 35 + today 35; starter had no deposit
set role authenticated;
select rent_house('flat1');
reset role;
select pg_temp.check(pg_temp.bal(:'p1') = 4420 - 245 - 35, 'flat1: deposit 245 + today 35');
\if :items
select pg_temp.check((select fridge from player_storage where user_id=:'p1') = 12, 'items storage follows the new home');
\endif
set role authenticated;
select buy_car('rwd24', 'New', '#2F6FD9');
do $$ begin perform leave_home(); raise exception 'should fail'; exception when others then
  if sqlerrm not like '%do not fit%' then raise; end if; raise notice 'ok: cannot move to the starter room with 2 cars'; end $$;
select sell_car((select id from player_cars where glb='rwd24'));
reset role;
select pg_temp.check(exists (select 1 from ledger where kind='car_sale' and amount = floor(3100 * 0.85 * 0.70)), 'BRZ buy-back 1,844 (85% x 70%)');
-- same day: claim already charged? renting today counted today's rent, so the claim must not charge again
select pg_temp.newday(:'p1');
update player_homes set last_rent_day = pg_temp.today() where user_id = :'p1';
select pg_temp.as_user(:'p1');
select pg_temp.bal(:'p1') as b0 \gset
set role authenticated; select claim_salary(); reset role;
select pg_temp.check(pg_temp.bal(:'p1') = :b0 + 130, 'rent not charged twice on the move-in day');

-- promotions and the 3-missed-days rule
update employment set days_worked = 34 where user_id = :'p1';
select pg_temp.newday(:'p1');
select pg_temp.as_user(:'p1');
set role authenticated; select claim_salary(); reset role;
select pg_temp.check((select job_code from employment where user_id=:'p1') = 'oficina.senior', 'promoted to Senior (35 days but one step per claim)');
select pg_temp.newday(:'p1');
set role authenticated; select claim_salary(); reset role;
select pg_temp.check((select job_code from employment where user_id=:'p1') = 'oficina.manager', 'promoted to Workshop Manager');
update employment set last_claim = pg_temp.today() - 3 where user_id = :'p1';
select econ_daily();
select pg_temp.check((select job_code from employment where user_id=:'p1') = 'oficina.manager', '2 missed days: still manager');
update employment set last_claim = pg_temp.today() - 4 where user_id = :'p1';
select econ_daily();
select pg_temp.check((select job_code from employment where user_id=:'p1') = 'oficina.senior', '3 missed days: back to Senior');

-- eviction after 14 unpaid PLAYED days -> starter room, extra cars sold to the dealer
select pg_temp.as_user(:'p2');
set role authenticated; select apply_job('news.vendor'); reset role;
select pg_temp.money(:'p2', 20000);
set role authenticated; select rent_house('flat2'); select buy_car('miata', 'Rough', null); select buy_car('sedan98', 'Rough', null); reset role;
update player_homes set owed_days = 13 where user_id = :'p2';
select pg_temp.money(:'p2', -pg_temp.bal(:'p2')::int);
select pg_temp.newday(:'p2');
-- the day's salary (85) is less than the rent (60) x 14 owed days: pays one day, 13 still owed -> not evicted
select pg_temp.as_user(:'p2');
set role authenticated; select claim_salary(); reset role;
select pg_temp.check((select house_code from player_homes where user_id=:'p2') = 'flat2' and (select owed_days from player_homes where user_id=:'p2') = 13, 'paid one day, 13 owed');
-- spend the money, play again -> 14 owed -> evicted
select pg_temp.money(:'p2', -pg_temp.bal(:'p2')::int);
select pg_temp.newday(:'p2');
update player_homes set owed_days = 14 where user_id = :'p2';
select pg_temp.as_user(:'p2');
set role authenticated; select claim_salary(); reset role;
select pg_temp.check((select house_code from player_homes where user_id=:'p2') = 'room', 'evicted to the starter room');
select pg_temp.check((select count(*) from player_cars where owner=:'p2') = 1, 'the car that did not fit was sold to the dealer');
select pg_temp.check(exists (select 1 from econ_events where user_id=:'p2' and kind='cars_sold'), 'cars_sold event');

-- buy a home while renting (deposit back), then sell it back (70%) -> starter room
select pg_temp.as_user(:'p3');
select pg_temp.money(:'p3', 30000);
set role authenticated;
select rent_house('studio');
select buy_house('flat1');
reset role;
select pg_temp.check((select tenure from player_homes where user_id=:'p3') = 'own', 'owns the flat');
select pg_temp.check(exists (select 1 from ledger where kind='refund' and user_id=:'p3' and amount = 140), 'studio deposit refunded');
set role authenticated; select sell_house(); reset role;
select pg_temp.check(exists (select 1 from ledger where kind='house_sale' and user_id=:'p3' and amount = 15050), 'flat sold back at 70% (15,050)');
select pg_temp.check((select house_code from player_homes where user_id=:'p3') = 'room', 'back in the starter room');

select pg_temp.check((select bool_and(w.balance = (select coalesce(sum(amount),0) from ledger l where l.user_id = w.user_id)) from wallets w), 'all wallets = sum(ledger)');
select pg_temp.check((select count(*) from cron.job where jobname='motoropolis-econ-daily') = 1, 'daily job scheduled');
\echo ALL TESTS PASSED
