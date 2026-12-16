-- Lists: two more record stores, one row per list and one per entry, so that
-- two devices ticking different entries don't overwrite each other.
alter table public.records drop constraint records_store_check;
alter table public.records add constraint records_store_check
  check (store in ('entry', 'item', 'move', 'reminder', 'food', 'meal', 'settings', 'cgm', 'list', 'listItem'));
