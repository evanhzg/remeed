-- Sharing a goal with the circle, one goal at a time: the owner sets `shared`
-- on a goal, members with the 'goals' scope then see it and its steps (editors
-- can act on them), and it gets a chat thread ('goal:<id>').
-- records_before_write is not touched. Checked by supabase/tests/goals_share.sql.

/* ---------- The 'goals' scope ---------- */

alter table public.shares drop constraint shares_scopes_check;
alter table public.shares add constraint shares_scopes_check
  check (scopes <@ array['diabetes', 'reminders', 'stock', 'lists', 'goals']);
alter table public.invites drop constraint invites_scopes_check;
alter table public.invites add constraint invites_scopes_check
  check (scopes <@ array['diabetes', 'reminders', 'stock', 'lists', 'goals'] and cardinality(scopes) > 0);

create or replace function public.store_scope(p_store text, p_id text) returns text
language sql immutable set search_path = '' as $$
  select case
    when p_store in ('entry', 'cgm', 'food', 'meal') then 'diabetes'
    when p_store = 'settings' and p_id in ('diabetes', 'carelink') then 'diabetes'
    when p_store = 'reminder' then 'reminders'
    when p_store in ('item', 'move') then 'stock'
    when p_store in ('list', 'listItem') then 'lists'
    when p_store in ('goal', 'step') then 'goals'
    else null
  end;
$$;

create or replace function public.thread_scope(p_thread text) returns text
language sql immutable set search_path = '' as $$
  select case split_part(p_thread, ':', 1)
    when 'reminder' then 'reminders'
    when 'item' then 'stock'
    when 'list' then 'lists'
    when 'goal' then 'goals'
    else null
  end;
$$;

alter table public.messages drop constraint messages_thread_check;
alter table public.messages add constraint messages_thread_check
  check (thread ~ '^(reminder|item|list|goal):[A-Za-z0-9_.:-]{1,100}$');
alter table public.thread_follows drop constraint thread_follows_thread_check;
alter table public.thread_follows add constraint thread_follows_thread_check
  check (thread ~ '^(reminder|item|list|goal):[A-Za-z0-9_.:-]{1,100}$');

/* ---------- Which goals members see ---------- */

-- Other stores: no extra condition. A goal: its own `shared`. A step: its
-- goal's. Security definer: it reads the owner's goal whatever the caller sees.
create function public.goal_visible(p_owner uuid, p_store text, p_data jsonb) returns boolean
language sql stable security definer set search_path = '' as $$
  select case
    when p_store not in ('goal', 'step') then true
    when p_data is null then false
    when p_store = 'goal' then coalesce(p_data->>'shared' = 'true', false)
    else exists (
      select 1 from public.records g
      where g.user_id = p_owner and g.store = 'goal' and g.id = p_data->>'goalId'
        and not g.deleted and g.data->>'shared' = 'true')
  end;
$$;

-- Owner, or a member with the thread's scope; a goal's thread only while the goal is shared.
create function public.thread_visible(p_owner uuid, p_thread text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(public.circle_can(p_owner, public.thread_scope(p_thread)), false)
    and (
      split_part(p_thread, ':', 1) <> 'goal'
      or (select auth.uid()) = p_owner
      or exists (
        select 1 from public.records g
        where g.user_id = p_owner and g.store = 'goal' and g.id = substr(p_thread, 6)
          and not g.deleted and g.data->>'shared' = 'true'));
$$;

revoke all on function public.goal_visible(uuid, text, jsonb), public.thread_visible(uuid, text) from public, anon;
grant execute on function public.goal_visible(uuid, text, jsonb), public.thread_visible(uuid, text) to authenticated;

/* ---------- Records: members ---------- */

drop policy "records: members read shared" on public.records;
create policy "records: members read shared" on public.records for select to authenticated
  using (public.member_can(user_id, public.store_scope(store, id), false) and public.goal_visible(user_id, store, data));

drop policy "records: editors add" on public.records;
create policy "records: editors add" on public.records for insert to authenticated
  with check (
    store in ('reminder', 'item', 'move', 'list', 'listItem', 'goal', 'step')
    and public.member_can(user_id, public.store_scope(store, id), true)
    and public.goal_visible(user_id, store, data)
    and (data is null or (jsonb_typeof(data) = 'object' and data->>'id' = id)));

drop policy "records: editors update" on public.records;
create policy "records: editors update" on public.records for update to authenticated
  using (
    store in ('reminder', 'item', 'move', 'list', 'listItem', 'goal', 'step')
    and public.member_can(user_id, public.store_scope(store, id), true)
    and public.goal_visible(user_id, store, data))
  with check (
    store in ('reminder', 'item', 'move', 'list', 'listItem', 'goal', 'step')
    and public.member_can(user_id, public.store_scope(store, id), true)
    and public.goal_visible(user_id, store, data)
    and (data is null or (jsonb_typeof(data) = 'object' and data->>'id' = id)));

/* ---------- Chat ---------- */

drop policy "messages: read in circle" on public.messages;
create policy "messages: read in circle" on public.messages for select to authenticated
  using (public.thread_visible(owner_id, thread));
drop policy "messages: write in circle" on public.messages;
create policy "messages: write in circle" on public.messages for insert to authenticated
  with check ((select auth.uid()) = author_id and public.thread_visible(owner_id, thread));
drop policy "messages: author sets reminder" on public.messages;
create policy "messages: author sets reminder" on public.messages for update to authenticated
  using ((select auth.uid()) = author_id)
  with check ((select auth.uid()) = author_id and public.thread_visible(owner_id, thread));

drop policy "follows: add own" on public.thread_follows;
create policy "follows: add own" on public.thread_follows for insert to authenticated
  with check ((select auth.uid()) = user_id and public.thread_visible(owner_id, thread));
