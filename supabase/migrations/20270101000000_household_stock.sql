-- A shared household stock: it stays the host's own stock (shares, scope 'stock').
--   * An item its owner keeps to themselves (data.private) is hidden from every member,
--     with its moves and its discussion.
--   * Quantity changes are applied by the server, under a lock (stock_change), so two people
--     at once never lose one. The owner's phone, which works offline, sends its items with the
--     version it last saw (stock_push): if someone changed the item since, nothing is written
--     and the phone merges first (lib/syncCore.ts).
--   * A move made by a member says who made it (data.by) and when, both set here.
-- Checked by supabase/tests/household_stock.sql.

/* ---------- Private items ---------- */

-- Other stores: no extra condition. An item: not private. A move: its item is not private.
-- Security definer: it reads the owner's item whatever the caller sees.
create function public.item_visible(p_owner uuid, p_store text, p_data jsonb) returns boolean
language sql stable security definer set search_path = '' as $$
  select case
    when p_store not in ('item', 'move') or p_data is null then true
    when p_store = 'item' then coalesce(p_data->>'private', 'false') <> 'true'
    else not exists (
      select 1 from public.records i
      where i.user_id = p_owner and i.store = 'item' and i.id = p_data->>'itemId' and i.data->>'private' = 'true')
  end;
$$;
revoke all on function public.item_visible(uuid, text, jsonb) from public, anon;
grant execute on function public.item_visible(uuid, text, jsonb) to authenticated;

-- As in 20261219000000_goals_share.sql, plus: a private item's thread is its owner's alone.
create or replace function public.thread_visible(p_owner uuid, p_thread text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(public.circle_can(p_owner, public.thread_scope(p_thread)), false)
    and (
      (select auth.uid()) = p_owner
      or case split_part(p_thread, ':', 1)
        when 'goal' then exists (
          select 1 from public.records g
          where g.user_id = p_owner and g.store = 'goal' and g.id = substr(p_thread, 6)
            and not g.deleted and g.data->>'shared' = 'true')
        when 'item' then not exists (
          select 1 from public.records i
          where i.user_id = p_owner and i.store = 'item' and i.id = substr(p_thread, 6)
            and i.data->>'private' = 'true')
        else true
      end);
$$;

/* ---------- Records: members ---------- */

drop policy "records: members read shared" on public.records;
create policy "records: members read shared" on public.records for select to authenticated
  using (
    public.member_can(user_id, public.store_scope(store, id), false)
    and public.goal_visible(user_id, store, data)
    and public.item_visible(user_id, store, data));

-- A member adds items and moves, never deletes one, and never touches a move already there:
-- the history says who did what.
drop policy "records: editors add" on public.records;
create policy "records: editors add" on public.records for insert to authenticated
  with check (
    store in ('reminder', 'item', 'move', 'list', 'listItem', 'goal', 'step')
    and public.member_can(user_id, public.store_scope(store, id), true)
    and public.goal_visible(user_id, store, data)
    and public.item_visible(user_id, store, data)
    and (store not in ('item', 'move') or not deleted)
    and (data is null or (jsonb_typeof(data) = 'object' and data->>'id' = id)));

drop policy "records: editors update" on public.records;
create policy "records: editors update" on public.records for update to authenticated
  using (
    store in ('reminder', 'item', 'list', 'listItem', 'goal', 'step')
    and public.member_can(user_id, public.store_scope(store, id), true)
    and public.goal_visible(user_id, store, data)
    and public.item_visible(user_id, store, data)
    and (store <> 'item' or not deleted))
  with check (
    store in ('reminder', 'item', 'list', 'listItem', 'goal', 'step')
    and public.member_can(user_id, public.store_scope(store, id), true)
    and public.goal_visible(user_id, store, data)
    and public.item_visible(user_id, store, data)
    and (store <> 'item' or not deleted)
    and (data is null or (jsonb_typeof(data) = 'object' and data->>'id' = id)));

-- Everything of 20261223000000_care.sql is kept. New: who made a move, and a deleted
-- private item stays private (its discussion and its moves outlive it).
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
    if new.store = 'item' and new.deleted and old.data->>'private' = 'true' then
      new.data := '{"private":true}';
    end if;
  elsif me is not null and me <> new.user_id then
    new.updated_at := clock_timestamp();
  end if;
  -- `by`: the member who made the move. Only a member's own insert sets it, to themselves;
  -- the owner can neither add nor change one. The service role (me is null) is not restricted.
  if new.store = 'move' and me is not null and jsonb_typeof(new.data) = 'object' then
    if tg_op = 'UPDATE' then
      new.data := (new.data - 'by') || case when old.data ? 'by' then jsonb_build_object('by', old.data->'by') else '{}'::jsonb end;
    elsif me <> new.user_id then
      new.data := new.data || jsonb_build_object('by', me, 'at', floor(extract(epoch from clock_timestamp()) * 1000)::bigint);
    else
      new.data := new.data - 'by';
    end if;
  end if;
  new.synced_at := clock_timestamp();
  return new;
end;
$$;

/* ---------- Quantity changes ---------- */

-- Adds p_delta to an item (never below 0) and records the move, in one go. The row is locked:
-- a second change waits, then counts from the new quantity. Runs as the caller, so every rule
-- above applies: an item one can't change is 'not_found'. p_move: {id, reason, boxes?,
-- reminderId?, occurrence?, at?}; nothing else is read, and `at` only from the owner's side.
-- The same move id, or the same reminder occurrence, counts once ('applied' is then false).
create function public.stock_change(p_owner uuid, p_item text, p_delta numeric, p_move jsonb) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
  cur jsonb;
  seen timestamptz;
  had numeric;
  v_delta numeric := round(p_delta, 3);
  v_id text := p_move->>'id';
  v_reason text := p_move->>'reason';
  v_reminder text := p_move->>'reminderId';
  v_occurrence text := p_move->>'occurrence';
  v_short numeric;
  v_move jsonb;
begin
  if v_delta is null or v_delta = 0 or abs(v_delta) > 100000
     or v_id is null or v_id !~ '^[A-Za-z0-9_-]{1,100}$'
     or v_reason is null or v_reason not in ('use', 'restock', 'correct')
     or char_length(v_reminder) > 100 or char_length(v_occurrence) > 40 then
    raise exception 'invalid' using errcode = '22023';
  end if;
  select data, updated_at into cur, seen from public.records
  where user_id = p_owner and store = 'item' and id = p_item and not deleted for update;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if exists (select 1 from public.records where user_id = p_owner and store = 'move' and id = v_id)
     or (v_reminder is not null and v_occurrence is not null and exists (
       select 1 from public.records m
       where m.user_id = p_owner and m.store = 'move' and not m.deleted and m.data->>'reason' = 'use'
         and m.data->>'reminderId' = v_reminder and m.data->>'occurrence' = v_occurrence)) then
    return jsonb_build_object('item', cur, 'applied', false);
  end if;

  had := case when jsonb_typeof(cur->'qty') = 'number' then greatest(0, (cur->>'qty')::numeric) else 0 end;
  cur := jsonb_set(cur, '{qty}', to_jsonb(trim_scale(greatest(0, round(had + v_delta, 3)))));
  update public.records set data = cur, updated_at = greatest(clock_timestamp(), seen + interval '1 millisecond')
  where user_id = p_owner and store = 'item' and id = p_item;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;

  -- What the stock could not give, as lib/consume.ts keeps it.
  v_short := trim_scale(greatest(0, round(-v_delta - had, 3)));
  v_move := jsonb_strip_nulls(jsonb_build_object(
    'id', v_id, 'itemId', p_item, 'delta', trim_scale(v_delta), 'reason', v_reason,
    -- A member's is replaced by the server's time (records_before_write).
    'at', case when jsonb_typeof(p_move->'at') = 'number' then p_move->'at' else to_jsonb(floor(extract(epoch from clock_timestamp()) * 1000)::bigint) end,
    'boxes', case when jsonb_typeof(p_move->'boxes') = 'number' and (p_move->>'boxes')::numeric between 1 and 999 then p_move->'boxes' end,
    'reminderId', v_reminder, 'occurrence', v_occurrence,
    'short', case when v_short > 0 then v_short end));
  insert into public.records (user_id, store, id, data, updated_at) values (p_owner, 'move', v_id, v_move, clock_timestamp());
  return jsonb_build_object('item', cur, 'applied', true);
end;
$$;

-- What else a member may change on an item: the quantity to be warned at, and the expiry date
-- read on a new box. Under the same lock, so a quantity changed meanwhile stays.
create function public.stock_edit(p_owner uuid, p_item text, p_patch jsonb) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
  cur jsonb;
  seen timestamptz;
begin
  if jsonb_typeof(p_patch) is distinct from 'object' or p_patch = '{}'::jsonb
     or p_patch - 'minQty' - 'expiresAt' <> '{}'::jsonb
     or (p_patch ? 'minQty' and (jsonb_typeof(p_patch->'minQty') <> 'number' or (p_patch->>'minQty')::numeric not between 0 and 100000))
     or (p_patch ? 'expiresAt' and (jsonb_typeof(p_patch->'expiresAt') <> 'number' or (p_patch->>'expiresAt')::numeric not between 0 and 32503680000000)) then
    raise exception 'invalid' using errcode = '22023';
  end if;
  select data, updated_at into cur, seen from public.records
  where user_id = p_owner and store = 'item' and id = p_item and not deleted for update;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  cur := cur || p_patch;
  update public.records set data = cur, updated_at = greatest(clock_timestamp(), seen + interval '1 millisecond')
  where user_id = p_owner and store = 'item' and id = p_item;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  return cur;
end;
$$;

-- The owner's phone sends its own items: [{id, data, deleted, updated_at, base}], `base` being
-- the updated_at of the version it last saw (null: it never saw one). A row changed since then
-- is left alone; the answer names the ones written, and the phone merges the others.
create function public.stock_push(p_rows jsonb) returns text[]
language plpgsql security invoker set search_path = '' as $$
declare
  me uuid := auth.uid();
  x jsonb;
  cur timestamptz;
  gone boolean;
  v text;
  written text[] := '{}';
begin
  if me is null or jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) > 500 then
    raise exception 'invalid' using errcode = '22023';
  end if;
  -- Always in the same order: two devices at once never wait for each other.
  for x in select e from jsonb_array_elements(p_rows) e order by e->>'id' loop
    v := null;
    gone := coalesce((x->>'deleted')::boolean, false);
    select updated_at into cur from public.records where user_id = me and store = 'item' and id = x->>'id' for update;
    if found then
      if cur is distinct from (x->>'base')::timestamptz then
        continue;
      end if;
      update public.records
      set data = case when gone then null else x->'data' end, deleted = gone, updated_at = (x->>'updated_at')::timestamptz
      where user_id = me and store = 'item' and id = x->>'id'
      returning id into v;
    else
      insert into public.records (user_id, store, id, data, deleted, updated_at)
      values (me, 'item', x->>'id', case when gone then null else x->'data' end, gone, (x->>'updated_at')::timestamptz)
      on conflict (user_id, store, id) do nothing
      returning id into v;
    end if;
    if v is not null then
      written := written || v;
    end if;
  end loop;
  return written;
end;
$$;

revoke all on function public.stock_change(uuid, text, numeric, jsonb), public.stock_edit(uuid, text, jsonb), public.stock_push(jsonb) from public, anon;
grant execute on function public.stock_change(uuid, text, numeric, jsonb), public.stock_edit(uuid, text, jsonb), public.stock_push(jsonb) to authenticated;
-- "Fait" in a notification (supabase/functions/reminder-action).
grant execute on function public.stock_change(uuid, text, numeric, jsonb) to service_role;
