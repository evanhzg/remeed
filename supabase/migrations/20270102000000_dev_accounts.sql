-- Accounts for testing: account_flags.dev. On a database that doesn't say it is the dev one, such an
-- account can't sign in, reads and writes nothing, gets nothing from the timers, and nobody sees it.
-- Fail-safe: only app_config 'env' = {"dev": true}, written by scripts/dev-db.mjs on dev.remeed.fr's own
-- database, makes them usable. Without that row, the database counts as production.
-- To flag an account (SQL editor):   select public.set_dev('someone@example.com');
-- and back:                          select public.set_dev('someone@example.com', false);
-- Checked by supabase/tests/dev_accounts.sql.

create table public.account_flags (
  user_id uuid primary key references auth.users (id) on delete cascade,
  dev boolean not null default false
);
alter table public.account_flags enable row level security;
-- No policy: neither the account nor anyone else reads or changes it from the app.
revoke all on public.account_flags from anon, authenticated;

create function public.is_dev_database() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select value ->> 'dev' = 'true' from public.app_config where key = 'env'), false);
$$;
revoke all on function public.is_dev_database() from public, anon, authenticated;

-- The dev accounts, where they must not show; empty on the dev database. The policies below call it
-- once per query, as the person asking: random ids of test accounts, nothing more.
create function public.hidden_accounts() returns uuid[]
language sql stable security definer set search_path = '' as $$
  select case when public.is_dev_database() then '{}'::uuid[]
    else coalesce((select array_agg(user_id) from public.account_flags where dev), '{}') end;
$$;
revoke all on function public.hidden_accounts() from public, anon;
grant execute on function public.hidden_accounts() to authenticated, service_role;

/* ---------- Not seen, and nothing to read with a session still open ---------- */

create policy "dev accounts stay on dev" on public.records as restrictive for all to authenticated
  using (user_id <> all ((select public.hidden_accounts())::uuid[]) and (select auth.uid()) <> all ((select public.hidden_accounts())::uuid[]));
create policy "dev accounts stay on dev" on public.profiles as restrictive for all to authenticated
  using (user_id <> all ((select public.hidden_accounts())::uuid[]) and (select auth.uid()) <> all ((select public.hidden_accounts())::uuid[]));
create policy "dev accounts stay on dev" on public.shares as restrictive for all to authenticated
  using (owner_id <> all ((select public.hidden_accounts())::uuid[]) and member_id <> all ((select public.hidden_accounts())::uuid[]));
create policy "dev accounts stay on dev" on public.share_views as restrictive for all to authenticated
  using (owner_id <> all ((select public.hidden_accounts())::uuid[]) and member_id <> all ((select public.hidden_accounts())::uuid[]));
create policy "dev accounts stay on dev" on public.messages as restrictive for all to authenticated
  using (owner_id <> all ((select public.hidden_accounts())::uuid[]) and author_id <> all ((select public.hidden_accounts())::uuid[])
    and (select auth.uid()) <> all ((select public.hidden_accounts())::uuid[]));
create policy "dev accounts stay on dev" on public.message_marks as restrictive for all to authenticated
  using (owner_id <> all ((select public.hidden_accounts())::uuid[]) and by_id <> all ((select public.hidden_accounts())::uuid[])
    and (select auth.uid()) <> all ((select public.hidden_accounts())::uuid[]));
create policy "dev accounts stay on dev" on public.push_subscriptions as restrictive for all to authenticated
  using (user_id <> all ((select public.hidden_accounts())::uuid[]));
create policy "dev accounts stay on dev" on public.widget_tokens as restrictive for all to authenticated
  using (user_id <> all ((select public.hidden_accounts())::uuid[]));
create policy "dev accounts stay on dev" on public.invites as restrictive for all to authenticated
  using (owner_id <> all ((select public.hidden_accounts())::uuid[]));

-- Whoever writes (the circle function is not bound by the policies): no circle with one.
create function public.shares_no_dev() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if array[new.owner_id, new.member_id] && public.hidden_accounts() then
    raise exception 'dev_account' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function public.shares_no_dev() from public, anon, authenticated;
create trigger shares_no_dev before insert on public.shares for each row execute function public.shares_no_dev();

/* ---------- Nothing stored, nothing sent ---------- */

-- As in 20261230000000_consent.sql, plus the dev accounts. Not in storage_allowed itself, which
-- 20261230010000_consent_required.sql replaces, on production maybe after this one.
create or replace function public.storage_check(p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_user = any (public.hidden_accounts()) then
    raise exception 'dev_account' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock_shared(hashtextextended('consent:' || p_user, 0));
  if not public.storage_allowed(p_user) then
    raise exception 'consent_required' using errcode = 'P0001';
  end if;
end;
$$;
-- What the timers (reminders, sensors) and the functions ask before doing anything for an account.
create or replace function public.storage_allowed_among(p_users uuid[]) returns setof uuid
language sql stable security definer set search_path = '' as $$
  select u from unnest(p_users) u where public.storage_allowed(u) and u <> all (public.hidden_accounts());
$$;

/* ---------- No way in ---------- */

-- Supabase Auth refuses a banned account, at sign-in and when a session renews itself. On production
-- its sessions, phones and widgets go with the flag; its data stays. That date is only ever ours.
create function public.account_flags_apply() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.dev and not public.is_dev_database() then
    update auth.users set banned_until = '2999-12-31T00:00:00Z' where id = new.user_id;
    delete from auth.sessions where user_id = new.user_id;
    delete from public.push_subscriptions where user_id = new.user_id;
    delete from public.widget_tokens where user_id = new.user_id;
  else
    update auth.users set banned_until = null where id = new.user_id and banned_until = '2999-12-31T00:00:00Z';
  end if;
  return null;
end;
$$;
revoke all on function public.account_flags_apply() from public, anon, authenticated;
create trigger account_flags_apply after insert or update on public.account_flags
for each row execute function public.account_flags_apply();

-- For the SQL editor only.
create function public.set_dev(p_email text, p_dev boolean default true) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v_id uuid := (select id from auth.users where lower(email) = lower(btrim(p_email)));
begin
  if v_id is null then
    raise exception 'no such account';
  end if;
  insert into public.account_flags (user_id, dev) values (v_id, p_dev)
  on conflict (user_id) do update set dev = excluded.dev;
  return p_dev;
end;
$$;
revoke all on function public.set_dev(text, boolean) from public, anon, authenticated, service_role;
