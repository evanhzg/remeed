-- remeed sync: one row per record of the app's local stores, owned by one account.
-- The phone stays the source of truth offline; this table is its copy and the
-- way a second device (or the push/widget functions) reads the same data.

create table public.records (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  -- Which local collection the record belongs to.
  store text not null check (store in ('entry', 'item', 'move', 'reminder', 'food', 'meal', 'settings')),
  id text not null check (char_length(id) between 1 and 100),
  -- The record as the app stores it; null once deleted.
  data jsonb check (data is null or pg_column_size(data) < 65536),
  deleted boolean not null default false,
  -- When the record last changed on a device: last write wins.
  updated_at timestamptz not null,
  -- When the server stored it: the cursor devices pull from.
  synced_at timestamptz not null default clock_timestamp(),
  primary key (user_id, store, id),
  check (deleted or data is not null)
);

create index records_pull_idx on public.records (user_id, synced_at);

-- The server stamps synced_at and ignores a write older than what it has.
create function public.records_before_write() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    if new.updated_at < old.updated_at then
      return null; -- stale: keep the newer row
    end if;
    new.user_id := old.user_id;
  end if;
  new.synced_at := clock_timestamp();
  return new;
end;
$$;

create trigger records_before_write
before insert or update on public.records
for each row execute function public.records_before_write();

-- Access: an account reads and writes only its own rows. No deletes:
-- a deletion is a tombstone (deleted = true), and deleting the account
-- removes everything through the foreign key.
alter table public.records enable row level security;

create policy "records: read own" on public.records
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "records: insert own" on public.records
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "records: update own" on public.records
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

revoke all on public.records from anon, authenticated;
grant select, insert, update on public.records to authenticated;
