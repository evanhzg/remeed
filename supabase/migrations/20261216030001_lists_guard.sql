-- App versions from before lists don't know the 'list'/'listItem' stores: on
-- their next sync they would send tombstones for every list they pulled. Only
-- clients that say they know lists (header x-remeed-client ≥ 2, sent by
-- lib/supabase.ts) may delete them; other deletions of lists are ignored.
create or replace function public.records_before_write() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    if new.updated_at < old.updated_at then
      return null; -- stale: keep the newer row
    end if;
    if new.deleted and not old.deleted and new.store in ('list', 'listItem')
       and coalesce((nullif(current_setting('request.headers', true), '')::json ->> 'x-remeed-client'), '0') < '2'
       and coalesce(current_setting('request.jwt.claims', true)::json ->> 'role', '') = 'authenticated' then
      return null; -- an older app deleting what it doesn't know
    end if;
    new.user_id := old.user_id;
  end if;
  new.synced_at := clock_timestamp();
  return new;
end;
$$;
