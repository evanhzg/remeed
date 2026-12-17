-- Check-ins and questionnaires (store 'track'), and what the person follows with
-- their support plan (settings/care). Private: public.store_scope() has no case for
-- either, so it returns null and no circle member can read or write them
-- (supabase/tests/care.sql checks it).
alter table public.records drop constraint records_store_check;
alter table public.records add constraint records_store_check
  check (store in ('entry', 'item', 'move', 'reminder', 'food', 'meal', 'settings', 'cgm', 'list', 'listItem', 'goal', 'step', 'track'));

-- Old-app guard, extended to 'track': apps that send x-remeed-client 4 know it.
-- Everything else is kept as 20261218000000_goals.sql left it.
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
    if new.deleted and not old.deleted and new.store in ('list', 'listItem', 'goal', 'step', 'track')
       and coalesce(current_setting('request.jwt.claims', true)::json ->> 'role', '') = 'authenticated' then
      client := coalesce(nullif(left(regexp_replace(
        coalesce(nullif(current_setting('request.headers', true), '')::json ->> 'x-remeed-client', ''), '\D', '', 'g'), 9), '')::int, 0);
      if (new.store in ('list', 'listItem') and client < 2) or (new.store in ('goal', 'step') and client < 3) or (new.store = 'track' and client < 4) then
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
