-- Sharing circle: the owner lets family, partner or carer see (and, for editors,
-- add to) parts of their space, and everyone can chat on an element.
-- Health data (GDPR art. 9): every access below is checked by RLS, and
-- supabase/tests/circle.sql exercises the allowed and denied cases.

/* ---------- Helpers ---------- */

-- Which share scope a record falls under; null = never shared.
create function public.store_scope(p_store text, p_id text) returns text
language sql immutable set search_path = '' as $$
  select case
    when p_store in ('entry', 'cgm', 'food', 'meal') then 'diabetes'
    when p_store = 'settings' and p_id in ('diabetes', 'carelink') then 'diabetes'
    when p_store = 'reminder' then 'reminders'
    when p_store in ('item', 'move') then 'stock'
    when p_store in ('list', 'listItem') then 'lists'
    else null
  end;
$$;

-- Which scope a chat thread ('reminder:<id>', 'item:<id>', 'list:<id>') falls under.
create function public.thread_scope(p_thread text) returns text
language sql immutable set search_path = '' as $$
  select case split_part(p_thread, ':', 1)
    when 'reminder' then 'reminders'
    when 'item' then 'stock'
    when 'list' then 'lists'
    else null
  end;
$$;

/* ---------- Profiles ---------- */

create table public.profiles (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 60),
  created_at timestamptz not null default now()
);

/* ---------- Shares ---------- */

create table public.shares (
  owner_id uuid not null references auth.users (id) on delete cascade,
  member_id uuid not null references auth.users (id) on delete cascade,
  role text not null check (role in ('viewer', 'editor')),
  scopes text[] not null default '{}' check (scopes <@ array['diabetes', 'reminders', 'stock', 'lists']),
  -- The member's own choice of notifications, always within the granted scopes.
  notify text[] not null default '{}',
  created_at timestamptz not null default now(),
  primary key (owner_id, member_id),
  check (owner_id <> member_id),
  check (notify <@ scopes)
);
create index shares_member_idx on public.shares (member_id);

-- Owner changes role and scopes; member changes only notify. Narrowed scopes
-- shrink notify. The service role (auth.uid() null) is not restricted.
create function public.shares_before_update() returns trigger
language plpgsql set search_path = '' as $$
declare me uuid := auth.uid();
begin
  new.owner_id := old.owner_id;
  new.member_id := old.member_id;
  new.created_at := old.created_at;
  if me is not null and me = old.member_id then
    if new.role is distinct from old.role or new.scopes is distinct from old.scopes then
      raise exception 'only the owner changes role and scopes' using errcode = '42501';
    end if;
  elsif me is not null and me = old.owner_id then
    new.notify := old.notify; -- the member's choice, not the owner's
  end if;
  new.notify := array(select distinct n from unnest(new.notify) n where n = any(new.scopes) order by n);
  return new;
end;
$$;
create trigger shares_before_update before update on public.shares
for each row execute function public.shares_before_update();

-- Can the signed-in user use `p_scope` of `p_owner`'s space as a member (not as owner)?
create function public.member_can(p_owner uuid, p_scope text, p_edit boolean) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_scope is not null and exists (
    select 1 from public.shares s
    where s.owner_id = p_owner and s.member_id = (select auth.uid())
      and p_scope = any(s.scopes) and (not p_edit or s.role = 'editor'));
$$;

-- Owner, or a member with the scope.
create function public.circle_can(p_owner uuid, p_scope text) returns boolean
language sql stable security definer set search_path = '' as $$
  select (select auth.uid()) = p_owner or public.member_can(p_owner, p_scope, false);
$$;

-- Two people in one circle: owner and member, or two members of the same owner.
create function public.is_circle_peer(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.shares s
    where (s.owner_id = (select auth.uid()) and s.member_id = p_user)
       or (s.member_id = (select auth.uid()) and s.owner_id = p_user))
  or exists (
    select 1 from public.shares a join public.shares b on a.owner_id = b.owner_id
    where a.member_id = (select auth.uid()) and b.member_id = p_user);
$$;

revoke all on function public.member_can(uuid, text, boolean), public.circle_can(uuid, text), public.is_circle_peer(uuid) from public, anon;
grant execute on function public.member_can(uuid, text, boolean), public.circle_can(uuid, text), public.is_circle_peer(uuid) to authenticated;

alter table public.shares enable row level security;
create policy "shares: read mine" on public.shares for select to authenticated
  using ((select auth.uid()) in (owner_id, member_id));
create policy "shares: update mine" on public.shares for update to authenticated
  using ((select auth.uid()) in (owner_id, member_id)) with check ((select auth.uid()) in (owner_id, member_id));
-- The owner revokes, the member leaves. Creating a share goes through the circle function.
create policy "shares: remove mine" on public.shares for delete to authenticated
  using ((select auth.uid()) in (owner_id, member_id));
revoke all on public.shares from anon, authenticated;
grant select, delete on public.shares to authenticated;
grant update (role, scopes, notify) on public.shares to authenticated;

alter table public.profiles enable row level security;
create policy "profiles: read own and circle" on public.profiles for select to authenticated
  using ((select auth.uid()) = user_id or public.is_circle_peer(user_id));
create policy "profiles: add own" on public.profiles for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "profiles: update own" on public.profiles for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
revoke all on public.profiles from anon, authenticated;
grant select, insert (user_id, name), update (name) on public.profiles to authenticated;

/* ---------- Invites ---------- */

create table public.invites (
  code_hash text primary key check (code_hash ~ '^[0-9a-f]{64}$'),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  role text not null check (role in ('viewer', 'editor')),
  scopes text[] not null check (scopes <@ array['diabetes', 'reminders', 'stock', 'lists'] and cardinality(scopes) > 0),
  expires_at timestamptz not null default now() + interval '7 days' check (expires_at <= now() + interval '7 days 1 minute'),
  used_by uuid references auth.users (id) on delete set null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);
create index invites_owner_idx on public.invites (owner_id);

alter table public.invites enable row level security;
create policy "invites: read own" on public.invites for select to authenticated using ((select auth.uid()) = owner_id);
create policy "invites: add own" on public.invites for insert to authenticated with check ((select auth.uid()) = owner_id);
create policy "invites: remove own" on public.invites for delete to authenticated using ((select auth.uid()) = owner_id);
revoke all on public.invites from anon, authenticated;
grant select, delete on public.invites to authenticated;
grant insert (code_hash, owner_id, role, scopes) on public.invites to authenticated;

-- Accepting: claims an unused, unexpired invite for p_user in one statement and
-- creates (or replaces) the share. Returns null when the code can't be used.
-- Only the circle function (service role) calls it.
create function public.claim_invite(p_hash text, p_user uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare inv public.invites;
begin
  update public.invites i set used_by = p_user, used_at = now()
  where i.code_hash = p_hash and i.used_at is null and i.expires_at > now() and i.owner_id <> p_user
  returning i.* into inv;
  if not found then
    return null;
  end if;
  insert into public.shares as s (owner_id, member_id, role, scopes)
  values (inv.owner_id, p_user, inv.role, inv.scopes)
  on conflict (owner_id, member_id) do update set role = excluded.role, scopes = excluded.scopes;
  return jsonb_build_object('owner_id', inv.owner_id, 'role', inv.role, 'scopes', to_jsonb(inv.scopes));
end;
$$;
revoke all on function public.claim_invite(text, uuid) from public, anon, authenticated;
grant execute on function public.claim_invite(text, uuid) to service_role;

-- Bad invite codes per (hashed) IP, for the circle function's rate limit. Service role only.
create table public.invite_attempts (
  ip_hash text not null,
  at timestamptz not null default now()
);
create index invite_attempts_idx on public.invite_attempts (ip_hash, at);
alter table public.invite_attempts enable row level security;
revoke all on public.invite_attempts from anon, authenticated;

/* ---------- Records: members ---------- */

-- Kept: owners read/insert/update their own rows (20261215000000_sync.sql).
create policy "records: members read shared" on public.records for select to authenticated
  using (public.member_can(user_id, public.store_scope(store, id), false));
create policy "records: editors add" on public.records for insert to authenticated
  with check (
    store in ('reminder', 'item', 'move', 'list', 'listItem')
    and public.member_can(user_id, public.store_scope(store, id), true)
    and (data is null or (jsonb_typeof(data) = 'object' and data->>'id' = id)));
create policy "records: editors update" on public.records for update to authenticated
  using (store in ('reminder', 'item', 'move', 'list', 'listItem') and public.member_can(user_id, public.store_scope(store, id), true))
  with check (
    store in ('reminder', 'item', 'move', 'list', 'listItem')
    and public.member_can(user_id, public.store_scope(store, id), true)
    and (data is null or (jsonb_typeof(data) = 'object' and data->>'id' = id)));

-- The row's key never changes on update, and a member's write is stamped with
-- the server's clock so it lands (and can't push the owner's edits out with a
-- future date). Keeps the lists guard of 20261216030001_lists_guard.sql.
create or replace function public.records_before_write() returns trigger
language plpgsql
set search_path = ''
as $$
declare me uuid := auth.uid();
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
    if new.deleted and not old.deleted and new.store in ('list', 'listItem')
       and coalesce((nullif(current_setting('request.headers', true), '')::json ->> 'x-remeed-client'), '0') < '2'
       and coalesce(current_setting('request.jwt.claims', true)::json ->> 'role', '') = 'authenticated' then
      return null; -- an older app deleting what it doesn't know
    end if;
  elsif me is not null and me <> new.user_id then
    new.updated_at := clock_timestamp();
  end if;
  new.synced_at := clock_timestamp();
  return new;
end;
$$;

/* ---------- Chat ---------- */

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  thread text not null check (thread ~ '^(reminder|item|list):[A-Za-z0-9_.:-]{1,100}$'),
  author_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 2000),
  remind_at timestamptz check (remind_at is null or remind_at < now() + interval '400 days'),
  created_at timestamptz not null default now()
);
create index messages_thread_idx on public.messages (owner_id, thread, created_at);
create index messages_recent_idx on public.messages (created_at);
create index messages_remind_idx on public.messages (remind_at) where remind_at is not null;

alter table public.messages enable row level security;
create policy "messages: read in circle" on public.messages for select to authenticated
  using (public.circle_can(owner_id, public.thread_scope(thread)));
create policy "messages: write in circle" on public.messages for insert to authenticated
  with check ((select auth.uid()) = author_id and public.circle_can(owner_id, public.thread_scope(thread)));
-- Only remind_at can change (column grant), by the author, while they still have access.
create policy "messages: author sets reminder" on public.messages for update to authenticated
  using ((select auth.uid()) = author_id)
  with check ((select auth.uid()) = author_id and public.circle_can(owner_id, public.thread_scope(thread)));
create policy "messages: author removes" on public.messages for delete to authenticated
  using ((select auth.uid()) = author_id);
revoke all on public.messages from anon, authenticated;
grant select, delete on public.messages to authenticated;
grant insert (owner_id, thread, author_id, body, remind_at), update (remind_at) on public.messages to authenticated;

create table public.thread_follows (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  owner_id uuid not null references auth.users (id) on delete cascade,
  thread text not null check (thread ~ '^(reminder|item|list):[A-Za-z0-9_.:-]{1,100}$'),
  created_at timestamptz not null default now(),
  primary key (user_id, owner_id, thread)
);
alter table public.thread_follows enable row level security;
create policy "follows: read own" on public.thread_follows for select to authenticated using ((select auth.uid()) = user_id);
create policy "follows: add own" on public.thread_follows for insert to authenticated
  with check ((select auth.uid()) = user_id and public.circle_can(owner_id, public.thread_scope(thread)));
create policy "follows: remove own" on public.thread_follows for delete to authenticated using ((select auth.uid()) = user_id);
revoke all on public.thread_follows from anon, authenticated;
grant select, insert (user_id, owner_id, thread), delete on public.thread_follows to authenticated;

/* ---------- Realtime ---------- */

-- Chat, and the owner's space seen by members (RLS applies to every event).
do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'messages') then
    alter publication supabase_realtime add table public.messages;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'records') then
    alter publication supabase_realtime add table public.records;
  end if;
end;
$$;
