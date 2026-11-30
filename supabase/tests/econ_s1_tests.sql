-- tests for the S1 economy migrations (run as postgres; switches to the authenticated role for player calls)
\set ON_ERROR_STOP 1
insert into auth.users (id) values ('11111111-1111-4111-8111-111111111111'), ('22222222-2222-4222-8222-222222222222'),
  ('33333333-3333-4333-8333-333333333333');
create or replace function pg_temp.as_user(u text) returns void language sql as $$ select set_config('request.jwt.claim.sub', u, false) $$;
create or replace function pg_temp.bal(u uuid) returns bigint language sql as $$ select balance from public.wallets where user_id = u $$;
create or replace function pg_temp.check(c boolean, m text) returns void language plpgsql as $$ begin if not coalesce(c, false) then raise exception 'FAIL: %', m; end if; raise notice 'ok: %', m; end $$;
create or replace function pg_temp.today() returns date language sql as $$ select (now() at time zone 'Europe/Lisbon')::date $$;
grant execute on all functions in schema pg_temp to authenticated;

-- catalog checks
select pg_temp.check((select price from car_catalog where glb='f40') = 95500, 'F40 95,500 TC');
select pg_temp.check((select price from car_catalog where glb='huracan') = 26000, 'Huracan 26,000 TC');
select pg_temp.check((select count(*) from car_catalog) = 33, '33 catalog cars');
select pg_temp.check((select daily_salary from job_catalog where code='oficina.mechanic') = 130, 'Mechanic 130 TC');
select pg_temp.check((select daily_salary from job_catalog where code='oficina.ceo') = 560, 'Workshop CEO 560');
select pg_temp.check((select daily_salary from job_catalog where code='news.manager') = 235, 'Editor 235');
select pg_temp.check((select seats from job_catalog where code='oficina.senior') = 18, 'oficina senior seats 18');
select pg_temp.check((select count(*) from job_catalog where tier = 4) = 16, '16 CEO posts');
select pg_temp.check(exists (select 1 from used_lot() where glb='miata' and condition='Rough' and price=780), 'Rough MX-5 780 TC on the lot');

-- player 1: junior mechanic, claims, rents, buys a used car
select pg_temp.as_user('11111111-1111-4111-8111-111111111111');
set role authenticated;
select apply_job('oficina.mechanic');
select claim_salary();
reset role;
select pg_temp.check(pg_temp.bal('11111111-1111-4111-8111-111111111111') = 130, 'first salary 130');

set role authenticated;
do $$ begin perform buy_car('miata', 'Rough', null); raise exception 'should fail'; exception when others then
  if sqlerrm not like 'not enough TC%' then raise; end if; raise notice 'ok: buy refused (%)', sqlerrm; end $$;
do $$ begin perform buy_car('f40', 'New', null); raise exception 'should fail'; exception when others then
  if sqlerrm not like '%auction%' then raise; end if; raise notice 'ok: F40 auction only'; end $$;
do $$ begin insert into public.ledger (user_id, amount, kind) values (auth.uid(), 99999, 'adjust'); raise exception 'should fail'; exception when insufficient_privilege then raise notice 'ok: client cannot write ledger'; end $$;
do $$ begin insert into public.player_cars (owner, glb, condition, price_paid) values (auth.uid(), 'f40', 'New', 1); raise exception 'should fail'; exception when insufficient_privilege then raise notice 'ok: client cannot write player_cars'; end $$;
reset role;
insert into ledger (user_id, amount, kind, ref) values ('11111111-1111-4111-8111-111111111111', 5000, 'adjust', 'test');
set role authenticated;
select buy_car('miata', 'Rough', '#ffffff');       -- not paintable: colour ignored
reset role;
select pg_temp.check(pg_temp.bal('11111111-1111-4111-8111-111111111111') = 5130 - 780 - 40, 'Rough MX-5 780 + 40 registration');
select pg_temp.check((select colour from player_cars where glb='miata') is null, 'factory paint kept');
select pg_temp.check((select sum(amount) from city_treasury) = 40, 'registration to treasury');
set role authenticated;
do $$ begin perform buy_car('rwd24', 'New', '#2f6fd9'); raise exception 'should fail'; exception when others then
  if sqlerrm not like 'no room%' then raise; end if; raise notice 'ok: car limit (%)', sqlerrm; end $$;
select rent_house('studio');
reset role;
select pg_temp.check(pg_temp.bal('11111111-1111-4111-8111-111111111111') = 4310 - 140 - 20, 'studio: deposit 140 + day 20');
set role authenticated;
do $$ begin perform buy_car('rwd24', 'New', '#123456'); raise exception 'should fail'; exception when others then
  if sqlerrm not like '%paint%' then raise; end if; raise notice 'ok: palette enforced'; end $$;
reset role;
insert into ledger (user_id, amount, kind, ref) values ('11111111-1111-4111-8111-111111111111', 2000, 'adjust', 'test');
set role authenticated;
select buy_car('rwd24', 'New', '#2F6FD9');
select * from my_cars();
reset role;
select pg_temp.check(pg_temp.bal('11111111-1111-4111-8111-111111111111') = 6150 - 3100 - 93, 'BRZ 3,100 + 93 registration');
set role authenticated;
select sell_car((select id from player_cars where glb='rwd24'));
reset role;
select pg_temp.check(pg_temp.bal('11111111-1111-4111-8111-111111111111') = 2957 + floor(3100 * 0.85 * 0.70), 'BRZ buy-back 1,844 (85% x 70%)');
-- the invariant
select pg_temp.check((select balance from wallets where user_id='11111111-1111-4111-8111-111111111111') =
                     (select sum(amount) from ledger where user_id='11111111-1111-4111-8111-111111111111'), 'balance = sum(ledger)');

-- rent over missed days: pretend the last paid day was 5 days ago and the last claim 3 days ago
update player_homes set paid_through = pg_temp.today() - 5 where user_id = '11111111-1111-4111-8111-111111111111';
delete from salary_claims where user_id = '11111111-1111-4111-8111-111111111111';
set role authenticated;
select claim_salary();
reset role;
select pg_temp.check((select paid_through from player_homes where user_id='11111111-1111-4111-8111-111111111111') = pg_temp.today(), 'rent caught up to today');
select pg_temp.check((select days_worked from employment where user_id='11111111-1111-4111-8111-111111111111') = 2, 'days worked 2');

-- promotion: 9 days worked -> next claim makes 10 -> Senior
update employment set days_worked = 9 where user_id = '11111111-1111-4111-8111-111111111111';
delete from salary_claims where user_id = '11111111-1111-4111-8111-111111111111';
set role authenticated;
select claim_salary();
reset role;
select pg_temp.check((select job_code from employment where user_id='11111111-1111-4111-8111-111111111111') = 'oficina.senior', 'promoted to Senior Mechanic');
select pg_temp.check((select taken from job_catalog where code='oficina.mechanic') = 0 and (select taken from job_catalog where code='oficina.senior') = 1, 'seat counters moved');

-- manager + 3 missed days -> demoted by the daily job
update employment set days_worked = 34 where user_id = '11111111-1111-4111-8111-111111111111';
delete from salary_claims where user_id = '11111111-1111-4111-8111-111111111111';
set role authenticated;
select claim_salary();
reset role;
select pg_temp.check((select job_code from employment where user_id='11111111-1111-4111-8111-111111111111') = 'oficina.manager', 'promoted to Workshop Manager');
update employment set last_claim = pg_temp.today() - 3 where user_id = '11111111-1111-4111-8111-111111111111';
select econ_daily();
select pg_temp.check((select job_code from employment where user_id='11111111-1111-4111-8111-111111111111') = 'oficina.manager', '2 missed days: still manager');
update employment set last_claim = pg_temp.today() - 4 where user_id = '11111111-1111-4111-8111-111111111111';
select econ_daily();
select pg_temp.check((select job_code from employment where user_id='11111111-1111-4111-8111-111111111111') = 'oficina.senior', '3 missed days: back to Senior');
select pg_temp.check(exists (select 1 from econ_events where kind='demoted'), 'demoted event');

-- CEO seat: one only. Player 2 at 70 days while player 3 holds it
select pg_temp.as_user('22222222-2222-4222-8222-222222222222');
set role authenticated; select apply_job('taxi.driver'); reset role;
select pg_temp.as_user('33333333-3333-4333-8333-333333333333');
set role authenticated; select apply_job('taxi.driver'); reset role;
update employment set job_code = 'taxi.ceo', days_worked = 80, last_claim = pg_temp.today() - 1 where user_id = '33333333-3333-4333-8333-333333333333';
update employment set job_code = 'taxi.manager', days_worked = 69, last_claim = pg_temp.today() - 1 where user_id = '22222222-2222-4222-8222-222222222222';
select pg_temp.as_user('22222222-2222-4222-8222-222222222222');
set role authenticated; select claim_salary(); reset role;
select pg_temp.check((select job_code from employment where user_id='22222222-2222-4222-8222-222222222222') = 'taxi.manager', 'CEO seat taken: stays manager');
select pg_temp.check(pg_temp.bal('22222222-2222-4222-8222-222222222222') = 275, 'B manager pay 275');

-- eviction: renter with no money, 14 owed days
select pg_temp.as_user('22222222-2222-4222-8222-222222222222');
set role authenticated; select rent_house('shared_room'); reset role;
update player_homes set paid_through = pg_temp.today() - 20 where user_id = '22222222-2222-4222-8222-222222222222';
-- spend the money first so rent cannot be paid
insert into ledger (user_id, amount, kind, ref) values ('22222222-2222-4222-8222-222222222222', -pg_temp.bal('22222222-2222-4222-8222-222222222222'), 'adjust', 'test');
select econ_daily();
select pg_temp.check(not exists (select 1 from player_homes where user_id='22222222-2222-4222-8222-222222222222'), 'evicted after 14 owed days');

-- buy a home while renting: deposit comes back
select pg_temp.as_user('11111111-1111-4111-8111-111111111111');
insert into ledger (user_id, amount, kind, ref) values ('11111111-1111-4111-8111-111111111111', 20000, 'adjust', 'test');
set role authenticated;
select buy_house('studio');
reset role;
select pg_temp.check((select tenure from player_homes where user_id='11111111-1111-4111-8111-111111111111') = 'own', 'owns the studio');
select pg_temp.check(exists (select 1 from ledger where kind='refund' and user_id='11111111-1111-4111-8111-111111111111'), 'deposit refunded');
set role authenticated; select sell_house(); reset role;
select pg_temp.check(exists (select 1 from ledger where kind='house_sale' and amount = 8050), 'studio sold back at 70% (8,050)');
select pg_temp.check((select bool_and(w.balance = (select coalesce(sum(amount),0) from ledger l where l.user_id = w.user_id)) from wallets w), 'all wallets = sum(ledger)');
select pg_temp.check((select count(*) from cron.job where jobname='motoropolis-econ-daily') = 1, 'daily job scheduled');
\echo ALL TESTS PASSED
