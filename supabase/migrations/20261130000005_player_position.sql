-- Motoropolis Online - on-foot play mode: the player's last position in the city (one row per player).
-- The page saves it every ~15 s while walking, on exit and when the tab is hidden; the next "Enter the city" resumes there.
-- Players read only their own row (RLS) and write only through save_position(): bounds clamped, NaN rejected,
-- at most one accepted write per 5 seconds per player. Deleted with the account (profiles -> on delete cascade).

create table if not exists public.player_state (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  x real not null default 0,
  z real not null default 0,
  yaw real not null default 0,
  place text check (place is null or place ~ '^[a-z_]{1,24}$'),   -- interior type when inside ('oficina', 'market'...), else null
  updated_at timestamptz not null default now()
);

alter table public.player_state enable row level security;
drop policy if exists player_state_owner_read on public.player_state;
create policy player_state_owner_read on public.player_state for select to authenticated using (user_id = (select auth.uid()));
revoke all on public.player_state from anon, authenticated;
grant select on public.player_state to authenticated;

-- city bounds in metres (CITY.bounds in src/js/roads/layout.js): x -560..1250, z -700..700
create or replace function public.save_position(p_x real, p_z real, p_yaw real, p_place text default null)
returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  vx real; vz real; vy real; vp text; n int;
begin
  if uid is null then raise exception 'not signed in'; end if;
  if not exists (select 1 from public.profiles where id = uid) then return false; end if;
  if p_x is null or p_z is null or p_x = 'NaN'::real or p_z = 'NaN'::real
     or p_x in ('Infinity'::real, '-Infinity'::real) or p_z in ('Infinity'::real, '-Infinity'::real) then return false; end if;
  vx := least(1250::real, greatest(-560::real, p_x));
  vz := least(700::real, greatest(-700::real, p_z));
  vy := coalesce(p_yaw, 0);
  if vy = 'NaN'::real or vy in ('Infinity'::real, '-Infinity'::real) then vy := 0; end if;
  vy := (vy::double precision - 2 * pi() * floor(vy::double precision / (2 * pi())))::real;   -- 0 .. 2*pi
  vp := case when p_place ~ '^[a-z_]{1,24}$' then p_place else null end;
  insert into public.player_state as ps (user_id, x, z, yaw, place, updated_at)
  values (uid, vx, vz, vy, vp, now())
  on conflict (user_id) do update set x = excluded.x, z = excluded.z, yaw = excluded.yaw, place = excluded.place, updated_at = now()
    where ps.updated_at < now() - interval '5 seconds';   -- rate limit: writes within 5 s of the last one are ignored
  get diagnostics n = row_count;
  return n > 0;
end $$;

create or replace function public.get_position()
returns table (x real, z real, yaw real, place text, updated_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select s.x, s.z, s.yaw, s.place, s.updated_at from public.player_state s where s.user_id = auth.uid();
$$;

revoke all on function public.save_position(real, real, real, text), public.get_position() from public, anon;
grant execute on function public.save_position(real, real, real, text), public.get_position() to authenticated;
