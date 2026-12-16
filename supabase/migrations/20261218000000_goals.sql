-- Goals and steps: two more record stores, one row per goal and one per step
-- (like lists and their entries). Private in v1: public.store_scope() has no
-- case for them, so it returns null and no circle member can read or write
-- them (supabase/tests/goals.sql checks it).
alter table public.records drop constraint records_store_check;
alter table public.records add constraint records_store_check
  check (store in ('entry', 'item', 'move', 'reminder', 'food', 'meal', 'settings', 'cgm', 'list', 'listItem', 'goal', 'step'));

-- Old-app guard, extended. An app that doesn't know a store sends tombstones
-- for every row of it that it pulled. The header x-remeed-client (sent by
-- lib/supabase.ts) says which stores the app knows: 2 lists, 3 goals. From
-- authenticated clients below that, deletions of those stores are ignored.
-- The header is now read as a number ('10' > '3'); a missing or odd one is 0.
-- Everything else is kept as 20261217000000_circle.sql left it: key pinned on
-- update, a member's write stamped with the server's clock, stale writes
-- dropped, the lists guard (< 2).
create or replace function public.records_before_write() returns trigger
language plpgsql
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  client int;
begin
  if tg_op = 'UPDATE' then
    new.user_id := old.user_id;
    new.store := old.store;
    new.id := old.id;
    if me is not null and me <> old.user_id then
      new.updated_at := greatest(clock_timestamp(), old.updated_at + interval '1 millisecond');
    elsif new.updated_at < old.updated_at then
      return null; -- stale: keep the newer row
    end if;
    if new.deleted and not old.deleted and new.store in ('list', 'listItem', 'goal', 'step')
       and coalesce(current_setting('request.jwt.claims', true)::json ->> 'role', '') = 'authenticated' then
      client := coalesce(nullif(left(regexp_replace(
        coalesce(nullif(current_setting('request.headers', true), '')::json ->> 'x-remeed-client', ''), '\D', '', 'g'), 9), '')::int, 0);
      if (new.store in ('list', 'listItem') and client < 2) or (new.store in ('goal', 'step') and client < 3) then
        return null; -- an older app deleting what it doesn't know
      end if;
    end if;
  elsif me is not null and me <> new.user_id then
    new.updated_at := clock_timestamp();
  end if;
  new.synced_at := clock_timestamp();
  return new;
end;
$$;
