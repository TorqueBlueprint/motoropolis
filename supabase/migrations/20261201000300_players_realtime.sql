-- Motoropolis Online - see other players in the city (src/online/players.js).
-- Movement goes over Supabase Realtime (broadcast + presence), never through tables: no DB write per step.
-- Channels are PRIVATE (the page subscribes with config.private = true), so Realtime checks these RLS policies on
-- realtime.messages when a client joins: only signed-in players with a profile, and only the Motoropolis topics:
--   mtp:lobby                      presence only: the "N players online" count
--   mtp:city                       everyone walking in the city
--   mtp:in:<interior>              everyone inside one interior type ('oficina', 'market', ...)
--   mtp:in:home:<cx>_<cz>          a house: the 40 m grid cell of its door, so different houses stay apart
-- Also turn OFF "Allow public access" in Dashboard -> Realtime -> Settings so public (non-private) channels are refused.

drop policy if exists mtp_players_receive on realtime.messages;
create policy mtp_players_receive on realtime.messages for select to authenticated
using (
  realtime.messages.extension in ('broadcast', 'presence')
  and (select realtime.topic()) ~ '^mtp:(lobby|city|in:[a-z_]{1,24}(:-?[0-9]{1,4}_-?[0-9]{1,4})?)$'
  and exists (select 1 from public.profiles p where p.id = (select auth.uid()))
);

drop policy if exists mtp_players_send on realtime.messages;
create policy mtp_players_send on realtime.messages for insert to authenticated
with check (
  realtime.messages.extension in ('broadcast', 'presence')
  and (select realtime.topic()) ~ '^mtp:(lobby|city|in:[a-z_]{1,24}(:-?[0-9]{1,4}_-?[0-9]{1,4})?)$'
  and exists (select 1 from public.profiles p where p.id = (select auth.uid()))
);

-- Name tags come from the server, not from what a peer claims: the linked YouTube channel title (public on YouTube),
-- otherwise 'Resident'. The Google account name (profiles.display_name) is deliberately NOT shown to other players.
-- At most 64 ids per call; unknown ids are simply not returned.
create or replace function public.player_tags(p_ids uuid[])
returns table (id uuid, tag text)
language sql stable security definer set search_path = '' as $$
  select p.id, left(coalesce(nullif(btrim(p.yt_title), ''), 'Resident'), 24)
  from public.profiles p
  where auth.uid() is not null
    and p.id = any (p_ids[1:64]);
$$;

revoke all on function public.player_tags(uuid[]) from public, anon;
grant execute on function public.player_tags(uuid[]) to authenticated;
