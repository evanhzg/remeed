-- Meed Tutors and Meedlings (docs/TUTORS.md). A Meedling is a minor's account; its tutors are the adults
-- responsible for it. Several of each, both ways.
--
-- CLOSED until a legal review: public.tutors_open() is true on the dev database, or with
--   insert into public.app_config (key, value) values ('tutors', '{"open": true}');
-- No such row is made here. Closed, every function below answers {"error": "closed"}, the triggers let
-- everything through as before, and a tutor's share made while it was open gives nothing.
--
-- A tutor's access is an ordinary row of public.shares (the minor owns, the tutor is an editor of every
-- scope), so every screen, notification and rule that exists works. What is new on that row: ends_at, the
-- 18th birthday, after which it gives nothing, whoever reads. Only the functions of this file set it.
-- Checked by supabase/tests/tutors.sql, and supabase/tests/tutors_race.sh for two people at once.

/* ---------- The gate ---------- */

create function public.tutors_open() returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_dev_database()
    or coalesce((select value -> 'open' = 'true'::jsonb from public.app_config where key = 'tutors'), false);
$$;
revoke all on function public.tutors_open() from public;
-- Signed out too: a child's new phone has no account yet, and must know whether to offer "I have a code".
grant execute on function public.tutors_open() to anon, authenticated, service_role;

/* ---------- Ages: from the birth date and the server's date in France, never the phone's ---------- */

create function public.today_fr() returns date
language sql stable set search_path = '' as $$ select (now() at time zone 'Europe/Paris')::date $$;

-- The day someone turns p_years. Born on 29 February: 1 March when that year has none, so that what
-- protects a minor never ends a day early.
create function public.birthday_at(p_birth date, p_years int) returns date
language sql immutable set search_path = '' as $$
  select (p_birth + make_interval(years => p_years))::date
    + case when extract(day from p_birth) = 29 and extract(month from p_birth) = 2
        and extract(day from p_birth + make_interval(years => p_years)) = 28 then 1 else 0 end;
$$;

create function public.age_on(p_birth date, p_day date) returns int
language sql immutable set search_path = '' as $$
  select n - case when p_day < public.birthday_at(p_birth, n) then 1 else 0 end
  from (select greatest(0, (extract(year from p_day) - extract(year from p_birth))::int) as n) y;
$$;

-- child: under 15, a tutor answers for the storage of their data. teen: 15 to 17, they answer. adult: 18.
create function public.age_band(p_birth date, p_day date) returns text
language sql immutable set search_path = '' as $$
  select case when p_day < public.birthday_at(p_birth, 15) then 'child'
    when p_day < public.birthday_at(p_birth, 18) then 'teen' else 'adult' end;
$$;

-- When the tutors' rights end: the first instant, in France, of the 18th birthday.
create function public.tutors_end(p_birth date) returns timestamptz
language sql stable set search_path = '' as $$
  select public.birthday_at(p_birth, 18)::timestamp at time zone 'Europe/Paris';
$$;
revoke all on function public.today_fr(), public.birthday_at(date, int), public.age_on(date, date), public.age_band(date, date), public.tutors_end(date)
  from public, anon, authenticated;

/* ---------- Tables: nobody reads or writes them directly, only the functions below ---------- */

-- made_by, confirmed_by and delete_asked_by have no key to the account: once it is gone they are a random
-- id with nothing behind it, and two tutors deleting theirs at once never wait for each other's rows.
create table public.minors (
  user_id uuid primary key references auth.users (id) on delete cascade,
  birth date not null,
  made_by uuid,
  -- new: the account was made by a tutor and has no e-mail or password. linked: it existed before.
  made text not null check (made in ('new', 'linked')),
  -- What the tutor chose to follow, under 15 only; handed to the child's phone once, then forgotten.
  follow text[] not null default '{}',
  created_at timestamptz not null default now(),
  -- The last time a phone was opened with a tutor's code.
  opened_at timestamptz,
  delete_asked_by uuid,
  delete_asked_at timestamptz,
  delete_confirmed_at timestamptz,
  delete_name text
);

create table public.guardianships (
  minor_id uuid not null references public.minors (user_id) on delete cascade,
  tutor_id uuid not null references auth.users (id) on delete cascade,
  since timestamptz not null default now(),
  -- Who said yes on the other side: the child, or the tutor already in place. Null for the one who made the account.
  confirmed_by uuid,
  primary key (minor_id, tutor_id),
  check (minor_id <> tutor_id)
);
create index guardianships_tutor_idx on public.guardianships (tutor_id);

-- Who declared or agreed to what, when, and which text was on the screen (TUTOR_TEXT_VERSION in
-- lib/tutorText.ts; git keeps each one). A declaration, not a proof. No key to the person who said it:
-- the line outlives their account, as a random id with nothing behind it.
create table public.tutor_statements (
  id bigint generated always as identity primary key,
  minor_id uuid not null references auth.users (id) on delete cascade,
  by_id uuid not null,
  kind text not null check (kind in ('authority', 'child_yes')),
  version int not null check (version between 1 and 1000),
  at timestamptz not null default clock_timestamp()
);
create index tutor_statements_minor_idx on public.tutor_statements (minor_id);

-- phone: opens a session on a Meedling's account. child: links an account that exists. tutor: another tutor.
-- Only SHA-256 are kept. The last two need a second code, shown on the other phone.
create table public.tutor_codes (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('phone', 'child', 'tutor')),
  hash text not null unique check (hash ~ '^[0-9a-f]{64}$'),
  made_by uuid not null references auth.users (id) on delete cascade,
  minor_id uuid references public.minors (user_id) on delete cascade,
  handover boolean not null default false,
  birth date,
  text_version int,
  consent_version int,
  expires_at timestamptz not null default now() + interval '10 minutes',
  taken_by uuid references auth.users (id) on delete cascade,
  taker_text int,
  taken_at timestamptz,
  confirm_hash text,
  confirm_until timestamptz,
  tries smallint not null default 0,
  done_at timestamptz,
  created_at timestamptz not null default now(),
  check ((kind = 'child') = (minor_id is null))
);
create index tutor_codes_maker_idx on public.tutor_codes (made_by);

-- Wrong codes typed by a signed-in account. (Signed out: invite_attempts, per address, as for invitations.)
create table public.tutor_tries (
  user_id uuid not null references auth.users (id) on delete cascade,
  at timestamptz not null default now()
);
create index tutor_tries_idx on public.tutor_tries (user_id, at);

-- What happened, one line per person told: the Meedling and each tutor see the same things. The push
-- function rings the new ones. Names are looked up when read; `note` only holds the first name of an
-- account that no longer exists.
create table public.tutor_news (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  minor_id uuid not null,
  kind text not null check (kind in ('joined', 'left', 'opened', 'code', 'code_all', 'consent_yes', 'consent_no', 'delete_asked', 'delete_cancelled', 'deleted')),
  actor_id uuid,
  other_id uuid,
  note text,
  at timestamptz not null default clock_timestamp()
);
create index tutor_news_user_idx on public.tutor_news (user_id, id desc);
create index tutor_news_minor_idx on public.tutor_news (minor_id);
create index tutor_news_at_idx on public.tutor_news (at);

alter table public.minors enable row level security;
alter table public.guardianships enable row level security;
alter table public.tutor_statements enable row level security;
alter table public.tutor_codes enable row level security;
alter table public.tutor_tries enable row level security;
alter table public.tutor_news enable row level security;
revoke all on public.minors, public.guardianships, public.tutor_statements, public.tutor_codes, public.tutor_tries, public.tutor_news
  from anon, authenticated, service_role;

alter table public.shares add column ends_at timestamptz;

-- The consent of a child under 15 is given by a tutor: who, and which text they read.
alter table public.consents add column given_by uuid, add column given_text int;
alter table public.consents add constraint consents_given_by_check check ((given_by is null) = (given_text is null));

/* ---------- Who is what ---------- */

create function public.minor_band(p_user uuid) returns text
language sql stable security definer set search_path = '' as $$
  select public.age_band(m.birth, public.today_fr()) from public.minors m where m.user_id = p_user and public.tutors_open();
$$;

-- For any function that must leave minors alone (search, invitations). False for everyone while closed.
create function public.is_minor(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(public.minor_band(p_user) in ('child', 'teen'), false);
$$;

create function public.tutor_of(p_tutor uuid, p_minor uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_minor(p_minor) and exists (select 1 from public.guardianships where minor_id = p_minor and tutor_id = p_tutor);
$$;
revoke all on function public.minor_band(uuid), public.is_minor(uuid), public.tutor_of(uuid, uuid) from public, anon, authenticated;
grant execute on function public.is_minor(uuid), public.tutor_of(uuid, uuid) to service_role;

-- The caller, or null: signed out, a test account on production, or closed.
create function public.tutor_me() returns uuid
language sql stable security definer set search_path = '' as $$
  select auth.uid() where public.tutors_open() and auth.uid() <> all (public.hidden_accounts());
$$;

create function public.tutor_lock(p_minor uuid) returns void
language sql security definer set search_path = '' as $$
  select pg_advisory_xact_lock(hashtextextended('tutors:' || p_minor, 0));
$$;

-- One line for the Meedling and each of its tutors, whoever did it.
create function public.tutor_tell(p_minor uuid, p_kind text, p_actor uuid, p_other uuid default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.tutor_news where minor_id = p_minor and at < now() - interval '400 days';
  insert into public.tutor_news (user_id, minor_id, kind, actor_id, other_id)
  select u.id, p_minor, p_kind, p_actor, p_other
  from auth.users u
  where u.id = p_minor or u.id in (select tutor_id from public.guardianships where minor_id = p_minor)
  -- Not someone whose account is being deleted at this very moment: the two would wait for each other.
  for key share of u skip locked;
end;
$$;
revoke all on function public.tutor_me(), public.tutor_lock(uuid), public.tutor_tell(uuid, text, uuid, uuid) from public, anon, authenticated;

/* ---------- The rules on the tables themselves ---------- */

create function public.minors_before_write() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if not public.tutors_open() then
      raise exception 'closed' using errcode = '42501';
    end if;
    if new.birth > public.today_fr() or public.age_band(new.birth, public.today_fr()) = 'adult' then
      raise exception 'age' using errcode = '22023';
    end if;
    if exists (select 1 from public.guardianships where tutor_id = new.user_id) then
      raise exception 'is_tutor' using errcode = 'P0001';
    end if;
  elsif new.birth <> old.birth then
    -- Only by hand (no function does it): the end of the tutors' rights follows.
    update public.shares s set ends_at = public.tutors_end(new.birth)
    where s.owner_id = new.user_id and s.ends_at is not null;
  end if;
  return new;
end;
$$;
create trigger minors_before_write before insert or update on public.minors
for each row execute function public.minors_before_write();

-- A minor's account goes only when a tutor asked for it and confirmed it just now (minor_delete_confirm),
-- whoever deletes it. The tutors are told; nothing else about the child stays with them.
create function public.minors_before_delete() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_minor(old.user_id) then
    return old;
  end if;
  if old.delete_confirmed_at is null or old.delete_confirmed_at < now() - interval '10 minutes' then
    raise exception 'minor_delete' using errcode = 'P0001';
  end if;
  delete from public.tutor_news where minor_id = old.user_id;
  insert into public.tutor_news (user_id, minor_id, kind, actor_id, note)
  select g.tutor_id, old.user_id, 'deleted', old.delete_asked_by, old.delete_name
  from public.guardianships g join auth.users u on u.id = g.tutor_id
  where g.minor_id = old.user_id;
  return old;
end;
$$;
create trigger minors_before_delete before delete on public.minors
for each row execute function public.minors_before_delete();

create function public.guardianships_before_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public.tutor_lock(new.minor_id);
  if not public.is_minor(new.minor_id) or public.is_minor(new.tutor_id) or new.tutor_id = any (public.hidden_accounts()) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if (select count(*) from public.guardianships where minor_id = new.minor_id) >= 6 then
    raise exception 'too_many' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
create trigger guardianships_before_insert before insert on public.guardianships
for each row execute function public.guardianships_before_insert();

-- A minor is never left without a tutor: not by leaving, not by deleting the tutor's account, not by two
-- tutors doing so at the same moment (the lock makes the second one look after the first is done).
create function public.guardianships_before_delete() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public.tutor_lock(old.minor_id);
  if public.is_minor(old.minor_id)
    and not exists (select 1 from public.guardianships where minor_id = old.minor_id and tutor_id <> old.tutor_id) then
    raise exception 'last_tutor' using errcode = 'P0001';
  end if;
  return old;
end;
$$;
create trigger guardianships_before_delete before delete on public.guardianships
for each row execute function public.guardianships_before_delete();

create function public.guardianships_tell() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    perform public.tutor_tell(new.minor_id, 'joined', new.tutor_id, new.confirmed_by);
  elsif public.is_minor(old.minor_id) then
    perform public.tutor_tell(old.minor_id, 'left', old.tutor_id);
  end if;
  return null;
end;
$$;
create trigger guardianships_tell after insert or delete on public.guardianships
for each row execute function public.guardianships_tell();

create function public.tutor_statements_append_only() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' and not exists (select 1 from auth.users where id = old.minor_id) then
    return old; -- the account is being deleted
  end if;
  raise exception 'tutor_statements is append-only' using errcode = '42501';
end;
$$;
create trigger tutor_statements_append_only before update or delete on public.tutor_statements
for each row execute function public.tutor_statements_append_only();

/* ---------- The share of a tutor: held, and over at 18 ---------- */

create function public.share_open(p_ends timestamptz) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_ends is null or (p_ends > now() and public.tutors_open());
$$;
revoke all on function public.share_open(timestamptz) from public, anon;
grant execute on function public.share_open(timestamptz) to authenticated, service_role;

create function public.tutor_share_held(p_owner uuid, p_member uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.tutor_of(p_member, p_owner)
    -- One of the two accounts is being deleted: the share goes with it (guardianships_before_delete has its word).
    and (select count(*) from auth.users where id in (p_owner, p_member)) = 2;
$$;
revoke all on function public.tutor_share_held(uuid, uuid) from public, anon, authenticated;
grant execute on function public.tutor_share_held(uuid, uuid) to service_role;
-- The same, for one of the two people: nobody learns of others.
create function public.tutor_share_mine(p_owner uuid, p_member uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select auth.uid() in (p_owner, p_member) and public.tutor_share_held(p_owner, p_member);
$$;
revoke all on function public.tutor_share_mine(uuid, uuid) from public, anon;
grant execute on function public.tutor_share_mine(uuid, uuid) to authenticated;

-- Neither side ends or changes it directly: a clear error. A function that clears many shares
-- (consent_withdraw) goes past it, and it stays. `notify` stays the tutor's own choice.
-- Not security definer: current_user is how the two are told apart.
create function public.shares_tutor_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and new.role = old.role and new.scopes = old.scopes then
    return new;
  end if;
  if current_user in ('authenticated', 'anon') then
    if public.tutor_share_mine(old.owner_id, old.member_id) then
      raise exception 'tutor_share' using errcode = '42501';
    end if;
  elsif public.tutor_share_held(old.owner_id, old.member_id) then
    if tg_op = 'DELETE' then
      return null;
    end if;
    new.role := old.role;
    new.scopes := old.scopes;
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;
create trigger shares_tutor_guard before update or delete on public.shares
for each row execute function public.shares_tutor_guard();

-- A minor joins nobody's circle and lets nobody into theirs by themselves, whichever way the share is
-- made (invitation, instant connection). Two exceptions: a tutor's own share, made by tutor_add, and the
-- circle of one of their tutors, who said yes by inviting them. Shares from before stay.
create function public.shares_minor_check() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.ends_at is null then
    if public.is_minor(new.owner_id) or (public.is_minor(new.member_id) and not public.tutor_of(new.owner_id, new.member_id)) then
      raise exception 'minor_needs_tutor' using errcode = 'P0001';
    end if;
    -- A tutor's share that ended at 18, then a new ordinary invitation: it starts afresh.
    delete from public.shares where owner_id = new.owner_id and member_id = new.member_id and ends_at <= now();
  elsif not public.is_minor(new.owner_id) then
    raise exception 'closed' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger shares_minor_check before insert on public.shares
for each row execute function public.shares_minor_check();

create function public.invites_minor_check() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if public.is_minor(new.owner_id) then
    raise exception 'minor_needs_tutor' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
create trigger invites_minor_check before insert on public.invites
for each row execute function public.invites_minor_check();

-- As in 20261224000000_design.sql. New: a tutor never waits for a plan, whatever is on sale.
create or replace function public.shares_before_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('circle:' || new.owner_id, 0));
  if new.ends_at is null
    and not exists (select 1 from public.shares where owner_id = new.owner_id and member_id = new.member_id)
    and not public.circle_room(new.owner_id) then
    raise exception 'circle_full' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

-- As in 20261217000000_circle.sql. New: the functions of this file, the only ones that change ends_at
-- (no one has the right to that column), may turn an ordinary share into a tutor's and back.
create or replace function public.shares_before_update() returns trigger
language plpgsql set search_path = '' as $$
declare me uuid := auth.uid();
begin
  new.owner_id := old.owner_id;
  new.member_id := old.member_id;
  new.created_at := old.created_at;
  if new.ends_at is distinct from old.ends_at then
    null;
  elsif me is not null and me = old.member_id then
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

-- As in 20261217000000_circle.sql. New: a share that ended gives nothing, from the very second it ends.
create or replace function public.member_can(p_owner uuid, p_scope text, p_edit boolean) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_scope is not null and exists (
    select 1 from public.shares s
    where s.owner_id = p_owner and s.member_id = (select auth.uid())
      and p_scope = any(s.scopes) and (not p_edit or s.role = 'editor')
      and (s.ends_at is null or public.share_open(s.ends_at)));
$$;

-- The same. The owner still reads the name of someone whose share ended, to say whether they stay.
create or replace function public.is_circle_peer(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.shares s
    where (s.owner_id = (select auth.uid()) and s.member_id = p_user)
       or (s.member_id = (select auth.uid()) and s.owner_id = p_user and (s.ends_at is null or public.share_open(s.ends_at))))
  or exists (
    select 1 from public.shares a join public.shares b on a.owner_id = b.owner_id
    where a.member_id = (select auth.uid()) and b.member_id = p_user
      and (a.ends_at is null or public.share_open(a.ends_at)) and (b.ends_at is null or public.share_open(b.ends_at)));
$$;

create policy "shares: a tutor's ends at 18" on public.shares as restrictive for all to authenticated
  using (ends_at is null or (select auth.uid()) = owner_id or public.share_open(ends_at));

-- As in 20261231000000_share_views.sql, for a share still open.
create or replace function public.mark_seen(p_owner uuid, p_scopes text[]) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  granted text[];
begin
  -- Locked, so that a scope being withdrawn right now can't get its row back.
  select s.scopes into granted from public.shares s where s.owner_id = p_owner and s.member_id = me and public.share_open(s.ends_at) for share;
  if not found then
    return;
  end if;
  insert into public.share_views as v (owner_id, member_id, scope, seen_at)
  select p_owner, me, g.scope, now()
  from (select distinct unnest(granted) as scope) g
  where g.scope = any(p_scopes)
  on conflict (owner_id, member_id, scope) do update set seen_at = excluded.seen_at
  where v.seen_at <= excluded.seen_at - interval '5 minutes';
end;
$$;

-- For the push function, which reads shares without these rules: the ones that give nothing any more.
create function public.ended_shares() returns table (owner_id uuid, member_id uuid)
language sql stable security definer set search_path = '' as $$
  select s.owner_id, s.member_id from public.shares s where s.ends_at is not null and not public.share_open(s.ends_at);
$$;
revoke all on function public.ended_shares() from public, anon, authenticated;
grant execute on function public.ended_shares() to service_role;

/* ---------- Consent to online storage ---------- */

-- Under 15: a tutor answers, and the line says who and which text. From 15: the person answers, and
-- nobody for them. Whoever writes the line (consent_give, consent_withdraw, minor_consent).
create function public.consents_minor() returns trigger
language plpgsql security definer set search_path = '' as $$
declare band text := public.minor_band(new.user_id);
begin
  if new.given_by is null and coalesce(current_setting('remeed.given_by', true), '') <> '' then
    new.given_by := current_setting('remeed.given_by', true)::uuid;
    new.given_text := current_setting('remeed.given_text', true)::int;
  end if;
  if band = 'child' then
    if new.given_by is null then
      raise exception 'tutor_needed' using errcode = 'P0001';
    end if;
    if not public.tutor_of(new.given_by, new.user_id) then
      raise exception 'not_allowed' using errcode = '42501';
    end if;
  elsif new.given_by is not null then
    raise exception 'own_answer' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
create trigger consents_minor before insert on public.consents
for each row execute function public.consents_minor();

create function public.consents_minor_tell() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if public.is_minor(new.user_id) then
    perform public.tutor_tell(new.user_id, case when new.given then 'consent_yes' else 'consent_no' end, coalesce(new.given_by, new.user_id));
  end if;
  return null;
end;
$$;
create trigger consents_minor_tell after insert on public.consents
for each row execute function public.consents_minor_tell();

/* ---------- Codes ---------- */

-- 10 characters out of 32 (50 bits): short enough to type, hopeless to guess in 10 minutes. The random
-- bytes are PostgreSQL's strong ones; byte 6 of a uuid is not all random and is left out.
create function public.tutor_new_code() returns text
language sql volatile set search_path = '' as $$
  select string_agg(substr('0123456789ABCDEFGHJKMNPQRSTVWXYZ', (get_byte(b.u, i) & 31) + 1, 1), '' order by i)
  from (select uuid_send(gen_random_uuid()) as u) b, unnest(array[0, 1, 2, 3, 4, 5, 9, 10, 11, 12]) i;
$$;
-- As typed: capitals or not, with or without the dash, O for 0, I or L for 1.
create function public.tutor_code_hash(p_code text) returns text
language sql immutable set search_path = '' as $$
  select encode(sha256(convert_to('tutor:' || translate(upper(regexp_replace(left(p_code, 40), '[^A-Za-z0-9]', '', 'g')), 'OIL', '011'), 'UTF8')), 'hex');
$$;
create function public.tutor_name(p_user uuid) returns text
language sql stable security definer set search_path = '' as $$ select name from public.profiles where user_id = p_user $$;
revoke all on function public.tutor_new_code(), public.tutor_code_hash(text), public.tutor_name(uuid) from public, anon, authenticated;

-- Makes the row and answers what the screen shows. The one before, for the same thing, is dead.
create function public.tutor_code_make(p_by uuid, p_kind text, p_minor uuid, p_handover boolean default false,
  p_birth date default null, p_text int default null, p_consent int default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_code text := public.tutor_new_code();
  r public.tutor_codes;
begin
  delete from public.tutor_codes where expires_at < now() - interval '1 day';
  delete from public.tutor_codes where kind = p_kind and minor_id is not distinct from p_minor and done_at is null
    and (made_by = p_by or p_kind = 'phone');
  insert into public.tutor_codes (kind, hash, made_by, minor_id, handover, birth, text_version, consent_version)
  values (p_kind, public.tutor_code_hash(v_code), p_by, p_minor, p_handover, p_birth, p_text, p_consent)
  returning * into r;
  return jsonb_build_object('id', r.id, 'code', v_code, 'expires_at', r.expires_at);
end;
$$;

-- A code that can still be used, for what the other phone shows first. The tutors function only
-- (service role): it counts the wrong ones per address.
create function public.tutor_code_peek(p_code text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('kind', c.kind, 'tutor', public.tutor_name(c.made_by), 'minor', public.tutor_name(c.minor_id),
    'handover', c.handover, 'band', public.age_band(coalesce(c.birth, m.birth), public.today_fr()), 'birth', c.birth, 'expires_at', c.expires_at)
  from public.tutor_codes c left join public.minors m on m.user_id = c.minor_id
  where public.tutors_open() and c.hash = public.tutor_code_hash(p_code)
    and c.expires_at > now() and c.taken_at is null and c.done_at is null
    and public.age_band(coalesce(c.birth, m.birth), public.today_fr()) <> 'adult'
    and (c.minor_id is null or public.tutor_of(c.made_by, c.minor_id));
$$;

-- Adds a tutor and their share, or turns the ordinary share they had into a tutor's.
create function public.tutor_add(p_minor uuid, p_tutor uuid, p_confirmed_by uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_all constant text[] := array['diabetes', 'reminders', 'stock', 'lists', 'goals'];
begin
  insert into public.shares as s (owner_id, member_id, role, scopes, ends_at)
  select p_minor, p_tutor, 'editor', v_all, public.tutors_end(m.birth) from public.minors m where m.user_id = p_minor
  on conflict (owner_id, member_id) do update set role = excluded.role, scopes = excluded.scopes, ends_at = excluded.ends_at;
  insert into public.guardianships (minor_id, tutor_id, confirmed_by) values (p_minor, p_tutor, p_confirmed_by);
end;
$$;
revoke all on function public.tutor_code_make(uuid, text, uuid, boolean, date, int, int), public.tutor_code_peek(text), public.tutor_add(uuid, uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.tutor_code_peek(text) to service_role;

/* ---------- a. A new Meedling (the tutors function, service role) ---------- */

create function public.meedling_may_create(p_tutor uuid) returns text
language sql stable security definer set search_path = '' as $$
  select case
    when not public.tutors_open() or p_tutor is null or p_tutor = any (public.hidden_accounts()) then 'closed'
    when public.is_minor(p_tutor) then 'minor'
    when public.tutor_name(p_tutor) is null then 'name' -- the child always knows who their tutor is
    when (select count(*) from public.guardianships where tutor_id = p_tutor) >= 10 then 'too_many'
  end;
$$;

-- p_child: an account just made, with nothing in it. p_text: the text of the declaration. p_consent: the
-- text of the consent to online storage (CONSENT_VERSION), needed under 15; from 15 it is theirs to give.
create function public.meedling_create(p_tutor uuid, p_child uuid, p_name text, p_birth date, p_follow text[], p_text int, p_consent int) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_no text := public.meedling_may_create(p_tutor);
  v_band text := public.age_band(p_birth, public.today_fr());
begin
  if v_no is not null then
    return jsonb_build_object('error', v_no);
  end if;
  if p_birth is null or p_birth > public.today_fr() or v_band = 'adult' then
    return jsonb_build_object('error', 'age');
  end if;
  if p_text is null or char_length(btrim(coalesce(p_name, ''))) not between 1 and 60 then
    return jsonb_build_object('error', 'form');
  end if;
  if v_band = 'child' and (p_consent is null or p_consent < public.consent_min_version()) then
    return jsonb_build_object('error', 'consent');
  end if;
  if exists (select 1 from public.records where user_id = p_child) or exists (select 1 from public.profiles where user_id = p_child) then
    return jsonb_build_object('error', 'form'); -- not a new account
  end if;
  insert into public.profiles (user_id, name) values (p_child, btrim(p_name));
  insert into public.minors (user_id, birth, made_by, made, follow)
  values (p_child, p_birth, p_tutor, 'new', case when v_band = 'child' then
    array(select distinct f from unnest(p_follow) f where f ~ '^[a-z]{2,20}$' limit 20) else '{}' end);
  insert into public.tutor_statements (minor_id, by_id, kind, version) values (p_child, p_tutor, 'authority', p_text);
  perform public.tutor_add(p_child, p_tutor, null);
  if v_band = 'child' then
    insert into public.consents (user_id, version, given, given_by, given_text) values (p_child, p_consent, true, p_tutor, p_text);
  end if;
  return public.tutor_code_make(p_tutor, 'phone', p_child) || jsonb_build_object('minor', p_child);
end;
$$;

-- Uses a phone's code, once. The function then makes the session.
create function public.meedling_open(p_code text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  c public.tutor_codes;
  v jsonb;
begin
  if public.tutor_code_peek(p_code) ->> 'kind' is distinct from 'phone' then
    return null;
  end if;
  update public.tutor_codes set done_at = now()
  where hash = public.tutor_code_hash(p_code) and kind = 'phone' and done_at is null and expires_at > now()
  returning * into c;
  if not found then
    return null;
  end if;
  select jsonb_build_object('id', m.user_id, 'email', u.email, 'name', public.tutor_name(m.user_id), 'follow', to_jsonb(m.follow),
    'tutor', public.tutor_name(c.made_by)) into v
  from public.minors m join auth.users u on u.id = m.user_id where m.user_id = c.minor_id;
  update public.minors set opened_at = now(), follow = '{}' where user_id = c.minor_id;
  perform public.tutor_tell(c.minor_id, 'opened', c.made_by);
  return v;
end;
$$;
revoke all on function public.meedling_may_create(uuid), public.meedling_create(uuid, uuid, text, date, text[], int, int), public.meedling_open(text)
  from public, anon, authenticated;
grant execute on function public.meedling_may_create(uuid), public.meedling_create(uuid, uuid, text, date, text[], int, int), public.meedling_open(text)
  to service_role;

/* ---------- What a signed-in person calls. Expected refusals are answers, {"error": …}, not exceptions ---------- */

-- A phone for a Meedling whose account a tutor made: the first one, another one, or after a loss.
-- p_end: the other phones are signed out, and any way in added since goes, so that only this code opens it.
create function public.meedling_code(p_minor uuid, p_end boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := public.tutor_me();
begin
  if me is null then
    return '{"error":"closed"}';
  end if;
  perform public.tutor_lock(p_minor);
  if not public.tutor_of(me, p_minor) then
    return '{"error":"not_tutor"}';
  end if;
  if (select made from public.minors where user_id = p_minor) <> 'new' then
    return '{"error":"own_sign_in"}'; -- their own e-mail, Google or passkey: nobody opens it for them
  end if;
  if p_end then
    delete from auth.sessions where user_id = p_minor;
    delete from auth.identities where user_id = p_minor and provider <> 'email';
    if to_regclass('auth.webauthn_credentials') is not null then
      execute 'delete from auth.webauthn_credentials where user_id = $1' using p_minor;
    end if;
    update auth.users set encrypted_password = '' where id = p_minor;
    delete from public.push_subscriptions where user_id = p_minor;
    delete from public.widget_tokens where user_id = p_minor;
  end if;
  perform public.tutor_tell(p_minor, case when p_end then 'code_all' else 'code' end, me);
  return public.tutor_code_make(me, 'phone', p_minor);
end;
$$;

-- The age and band a birth date gives today, for the next question on the screen.
create function public.minor_age(p_birth date) returns jsonb
language sql stable security definer set search_path = '' as $$
  select case
    when public.tutor_me() is null then '{"error":"closed"}'::jsonb
    when p_birth is null or p_birth > public.today_fr() or public.age_band(p_birth, public.today_fr()) = 'adult' then '{"error":"age"}'::jsonb
    else jsonb_build_object('band', public.age_band(p_birth, public.today_fr()), 'age', public.age_on(p_birth, public.today_fr())) end;
$$;

-- b. A child who already has remeed: the tutor starts, with the birth date and the declaration.
create function public.child_link_start(p_birth date, p_text int, p_consent int) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := public.tutor_me();
  v_no text;
begin
  v_no := public.meedling_may_create(me);
  if v_no is not null then
    return jsonb_build_object('error', v_no);
  end if;
  if p_birth is null or p_birth > public.today_fr() or public.age_band(p_birth, public.today_fr()) = 'adult' then
    return '{"error":"age"}';
  end if;
  if p_text is null then
    return '{"error":"form"}';
  end if;
  if public.age_band(p_birth, public.today_fr()) = 'child' and (p_consent is null or p_consent < public.consent_min_version()) then
    return '{"error":"consent"}';
  end if;
  return public.tutor_code_make(me, 'child', null, false, p_birth, p_text, p_consent);
end;
$$;

-- c. Another tutor, invited by one in place. p_handover: the one who invites leaves when the other is there.
create function public.tutor_invite(p_minor uuid, p_handover boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := public.tutor_me();
begin
  if me is null then
    return '{"error":"closed"}';
  end if;
  if not public.tutor_of(me, p_minor) then
    return '{"error":"not_tutor"}';
  end if;
  if not p_handover and (select count(*) from public.guardianships where minor_id = p_minor) >= 6 then
    return '{"error":"too_many"}';
  end if;
  return public.tutor_code_make(me, 'tutor', p_minor, coalesce(p_handover, false));
end;
$$;

-- The other phone says yes, having read p_text: the child (b), or the new tutor, who declares (c).
-- Nothing is opened yet: they get 6 digits, for the one who invited to type.
create function public.tutor_code_accept(p_code text, p_text int) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := public.tutor_me();
  c public.tutor_codes;
  v_digits text;
  v_no text;
begin
  if me is null then
    return '{"error":"closed"}';
  end if;
  if p_text is null then
    return '{"error":"form"}';
  end if;
  delete from public.tutor_tries where at < now() - interval '1 day';
  if (select count(*) from public.tutor_tries where user_id = me and at > now() - interval '1 hour') >= 10 then
    return '{"error":"rate"}';
  end if;
  if public.tutor_code_peek(p_code) is not null then
    select * into c from public.tutor_codes
    where hash = public.tutor_code_hash(p_code) and kind in ('child', 'tutor') and taken_at is null and done_at is null for update;
  end if;
  if c.id is null then
    insert into public.tutor_tries (user_id) values (me);
    return '{"error":"invalid"}';
  end if;
  v_no := case
    when c.made_by = me then 'self'
    when public.tutor_name(me) is null then 'name'
    when c.kind = 'child' and exists (select 1 from public.minors where user_id = me) then 'has_tutor'
    when c.kind = 'child' and exists (select 1 from public.guardianships where tutor_id = me) then 'is_tutor'
    when c.kind = 'tutor' and public.is_minor(me) then 'minor'
    when c.kind = 'tutor' and public.tutor_of(me, c.minor_id) then 'already'
  end;
  if v_no is not null then
    return jsonb_build_object('error', v_no);
  end if;
  v_digits := lpad(((('x' || left(replace(gen_random_uuid()::text, '-', ''), 12))::bit(48)::bigint) % 1000000)::text, 6, '0');
  update public.tutor_codes set taken_by = me, taken_at = now(), taker_text = p_text,
    confirm_hash = encode(sha256(convert_to(c.id || ':' || v_digits, 'UTF8')), 'hex'), confirm_until = now() + interval '10 minutes'
  where id = c.id returning * into c;
  return jsonb_build_object('id', c.id, 'confirm', v_digits, 'until', c.confirm_until);
end;
$$;

-- The one who invited types the 6 digits: 5 tries, then a new code is needed. Only here does the link exist.
create function public.tutor_code_confirm(p_id uuid, p_digits text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := public.tutor_me();
  c public.tutor_codes;
  v_band text;
  v_lock text;
begin
  if me is null then
    return '{"error":"closed"}';
  end if;
  -- The lock on the child before the row, as everywhere: a tutor's deletion takes them in that order.
  select public.tutor_lock(coalesce(minor_id, taken_by)) from public.tutor_codes
  where id = p_id and made_by = me and coalesce(minor_id, taken_by) is not null into v_lock;
  select * into c from public.tutor_codes where id = p_id and made_by = me and kind in ('child', 'tutor') for update;
  if c.id is null or c.done_at is not null or c.taken_at is null or c.confirm_until <= now() or c.tries >= 5 then
    return '{"error":"expired"}';
  end if;
  if c.confirm_hash is distinct from encode(sha256(convert_to(c.id || ':' || regexp_replace(left(p_digits, 20), '\D', '', 'g'), 'UTF8')), 'hex') then
    update public.tutor_codes set tries = tries + 1 where id = c.id;
    return jsonb_build_object('error', 'wrong', 'left', 4 - c.tries);
  end if;

  if c.kind = 'child' then
    v_band := public.age_band(c.birth, public.today_fr());
    -- What was true when each said yes may not be any more.
    if public.meedling_may_create(me) is not null or v_band = 'adult'
      or exists (select 1 from public.minors where user_id = c.taken_by) or exists (select 1 from public.guardianships where tutor_id = c.taken_by) then
      return '{"error":"expired"}';
    end if;
    insert into public.minors (user_id, birth, made_by, made) values (c.taken_by, c.birth, me, 'linked');
    insert into public.tutor_statements (minor_id, by_id, kind, version)
    values (c.taken_by, me, 'authority', c.text_version), (c.taken_by, c.taken_by, 'child_yes', c.taker_text);
    perform public.tutor_add(c.taken_by, me, c.taken_by);
    if v_band = 'child' then
      insert into public.consents (user_id, version, given, given_by, given_text) values (c.taken_by, c.consent_version, true, me, c.text_version);
    end if;
  else
    if not public.tutor_of(me, c.minor_id) or public.is_minor(c.taken_by) or public.tutor_of(c.taken_by, c.minor_id) then
      return '{"error":"expired"}';
    end if;
    if not c.handover and (select count(*) from public.guardianships where minor_id = c.minor_id) >= 6 then
      return '{"error":"too_many"}';
    end if;
    insert into public.tutor_statements (minor_id, by_id, kind, version) values (c.minor_id, c.taken_by, 'authority', c.taker_text);
    if c.handover and (select count(*) from public.guardianships where minor_id = c.minor_id) >= 6 then
      -- Full: the one who leaves makes room. Another tutor remains, so this is allowed.
      delete from public.guardianships where minor_id = c.minor_id and tutor_id = me;
      delete from public.shares where owner_id = c.minor_id and member_id = me;
      perform public.tutor_add(c.minor_id, c.taken_by, me);
    else
      perform public.tutor_add(c.minor_id, c.taken_by, me);
      if c.handover then
        delete from public.guardianships where minor_id = c.minor_id and tutor_id = me;
        delete from public.shares where owner_id = c.minor_id and member_id = me;
      end if;
    end if;
  end if;
  update public.tutor_codes set done_at = now(), confirm_hash = null where id = c.id;
  return jsonb_build_object('ok', true, 'minor', coalesce(c.minor_id, c.taken_by));
end;
$$;

-- Where it stands, for the two people concerned: the screens ask while they are open.
create function public.tutor_code_state(p_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select jsonb_build_object('status', case
        when c.done_at is not null then 'done'
        when c.tries >= 5 then 'over'
        when c.taken_at is not null then case when c.confirm_until > now() then 'taken' else 'over' end
        when c.expires_at > now() then 'waiting' else 'over' end,
      'name', public.tutor_name(case when c.made_by = me.id then c.taken_by else c.made_by end),
      'minor', coalesce(c.minor_id, case when c.done_at is not null then c.taken_by end))
    from public.tutor_codes c where c.id = p_id and me.id in (c.made_by, c.taken_by)), '{"status":"over"}')
  from (select public.tutor_me() as id) me;
$$;

create function public.tutor_code_cancel(p_id uuid) returns void
language sql security definer set search_path = '' as $$
  delete from public.tutor_codes where id = p_id and done_at is null and public.tutor_me() in (made_by, taken_by);
$$;

-- Leaving, while another tutor remains. (The trigger says the same, for everyone and every way.)
create function public.tutor_leave(p_minor uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := public.tutor_me();
begin
  if me is null then
    return '{"error":"closed"}';
  end if;
  perform public.tutor_lock(p_minor);
  if not public.tutor_of(me, p_minor) then
    return '{"error":"not_tutor"}';
  end if;
  if not exists (select 1 from public.guardianships where minor_id = p_minor and tutor_id <> me) then
    return '{"error":"last_tutor"}';
  end if;
  delete from public.guardianships where minor_id = p_minor and tutor_id = me;
  delete from public.shares where owner_id = p_minor and member_id = me;
  return '{"ok":true}';
end;
$$;

-- Under 15: a tutor's yes or no to online storage. A no erases what is online, as consent_withdraw does
-- for anyone: it is that very function, run for the child.
create function public.minor_consent(p_minor uuid, p_given boolean, p_version int, p_text int) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := public.tutor_me();
  last public.consents;
  v_claims text := coalesce(current_setting('request.jwt.claims', true), '');
  v_sub text := coalesce(current_setting('request.jwt.claim.sub', true), '');
begin
  if me is null then
    return '{"error":"closed"}';
  end if;
  perform public.tutor_lock(p_minor);
  if not public.tutor_of(me, p_minor) then
    return '{"error":"not_tutor"}';
  end if;
  if public.minor_band(p_minor) <> 'child' then
    return '{"error":"own_answer"}';
  end if;
  if p_given is null or p_text is null or p_version is null or p_version < public.consent_min_version() then
    return '{"error":"form"}';
  end if;
  if p_given then
    perform pg_advisory_xact_lock(hashtextextended('consent:' || p_minor, 0));
    select * into last from public.consents where user_id = p_minor and kind = 'health_storage' order by id desc limit 1;
    if last.id is null or not last.given or last.version <> p_version then
      insert into public.consents (user_id, version, given, given_by, given_text) values (p_minor, p_version, true, me, p_text);
    end if;
  else
    perform set_config('remeed.given_by', me::text, true), set_config('remeed.given_text', p_text::text, true);
    perform set_config('request.jwt.claims', jsonb_build_object('sub', p_minor, 'role', 'authenticated')::text, true), set_config('request.jwt.claim.sub', p_minor::text, true);
    perform public.consent_withdraw(p_version);
    perform set_config('request.jwt.claims', v_claims, true), set_config('request.jwt.claim.sub', v_sub, true);
    perform set_config('remeed.given_by', '', true), set_config('remeed.given_text', '', true);
  end if;
  return '{"ok":true}';
end;
$$;

-- Turned 15 with a tutor's yes: it holds until they answer, so that no reminder stops on a birthday.
-- This is their own yes (consent_give adds nothing after a yes); their no is consent_withdraw.
create function public.minor_own_yes(p_version int) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := public.tutor_me();
begin
  if me is null then
    return '{"error":"closed"}';
  end if;
  if public.minor_band(me) is distinct from 'teen' then
    return '{"error":"not_yours"}';
  end if;
  if p_version is null or p_version < public.consent_min_version() then
    return '{"error":"form"}';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('consent:' || me, 0));
  insert into public.consents (user_id, version, given) values (me, p_version, true);
  return '{"ok":true}';
end;
$$;

/* ---------- Deleting a Meedling's account ---------- */

-- From when it can be confirmed: at once for the only tutor, after 3 days when there are others to see it.
create function public.minor_delete_from(p_minor uuid) returns timestamptz
language sql stable security definer set search_path = '' as $$
  select m.delete_asked_at + case when (select count(*) from public.guardianships where minor_id = p_minor) > 1 then interval '3 days' else interval '0' end
  from public.minors m where m.user_id = p_minor and m.delete_asked_at > now() - interval '30 days';
$$;

create function public.minor_delete_ask(p_minor uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := public.tutor_me();
begin
  if me is null then
    return '{"error":"closed"}';
  end if;
  perform public.tutor_lock(p_minor);
  if not public.tutor_of(me, p_minor) then
    return '{"error":"not_tutor"}';
  end if;
  if public.minor_delete_from(p_minor) is null then
    update public.minors set delete_asked_by = me, delete_asked_at = now(), delete_confirmed_at = null where user_id = p_minor;
    perform public.tutor_tell(p_minor, 'delete_asked', me);
  end if;
  return jsonb_build_object('ok', true, 'from', public.minor_delete_from(p_minor));
end;
$$;

-- Any tutor stops it.
create function public.minor_delete_cancel(p_minor uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := public.tutor_me();
begin
  if me is null then
    return '{"error":"closed"}';
  end if;
  perform public.tutor_lock(p_minor);
  if not public.tutor_of(me, p_minor) then
    return '{"error":"not_tutor"}';
  end if;
  update public.minors set delete_asked_by = null, delete_asked_at = null, delete_confirmed_at = null where user_id = p_minor and delete_asked_at is not null;
  if found then
    perform public.tutor_tell(p_minor, 'delete_cancelled', me);
  end if;
  return '{"ok":true}';
end;
$$;

-- The second yes, with the first name typed. The account function then deletes, within 10 minutes.
create function public.minor_delete_confirm(p_minor uuid, p_name text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := public.tutor_me();
begin
  if me is null then
    return '{"error":"closed"}';
  end if;
  perform public.tutor_lock(p_minor);
  if not public.tutor_of(me, p_minor) then
    return '{"error":"not_tutor"}';
  end if;
  if public.minor_delete_from(p_minor) is null then
    return '{"error":"not_asked"}';
  end if;
  if public.minor_delete_from(p_minor) > now() then
    return '{"error":"too_soon"}';
  end if;
  if lower(btrim(coalesce(p_name, ''))) is distinct from lower(btrim(public.tutor_name(p_minor))) then
    return '{"error":"name"}';
  end if;
  update public.minors set delete_asked_by = me, delete_confirmed_at = now(), delete_name = public.tutor_name(p_minor) where user_id = p_minor;
  return '{"ok":true}';
end;
$$;

-- For the account function. May p_user delete p_target (themselves, or a Meedling of theirs)? Null: yes.
create function public.account_delete_check(p_user uuid, p_target uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select case
    when p_target <> p_user then case
      when public.tutor_of(p_user, p_target) and exists (select 1 from public.minors where user_id = p_target and delete_confirmed_at > now() - interval '9 minutes') then null
      else '{"error":"confirm"}'::jsonb end
    when public.is_minor(p_user) then '{"error":"minor"}'::jsonb
    else (
      select jsonb_build_object('error', 'last_tutor', 'children', jsonb_agg(jsonb_build_object('id', g.minor_id, 'name', public.tutor_name(g.minor_id))))
      from public.guardianships g
      where g.tutor_id = p_user and public.is_minor(g.minor_id)
        and not exists (select 1 from public.guardianships o where o.minor_id = g.minor_id and o.tutor_id <> p_user)
      having count(*) > 0)
  end;
$$;
revoke all on function public.minor_delete_from(uuid), public.account_delete_check(uuid, uuid) from public, anon, authenticated;
grant execute on function public.account_delete_check(uuid, uuid) to service_role;

/* ---------- 18 ---------- */

-- The person, now an adult, says whether someone who was their tutor stays, as an ordinary member of their
-- circle that they can change or remove like anyone. Until they do, that share gives nothing.
create function public.adult_answer(p_tutor uuid, p_keep boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := public.tutor_me();
begin
  if me is null then
    return '{"error":"closed"}';
  end if;
  if public.minor_band(me) is distinct from 'adult' or not exists (select 1 from public.guardianships where minor_id = me and tutor_id = p_tutor) then
    return '{"error":"not_yours"}';
  end if;
  if p_keep then
    update public.shares set ends_at = null where owner_id = me and member_id = p_tutor;
  else
    delete from public.shares where owner_id = me and member_id = p_tutor;
  end if;
  delete from public.guardianships where minor_id = me and tutor_id = p_tutor;
  -- Everyone answered for: nothing says any more that this account was a minor's.
  delete from public.minors where user_id = me and not exists (select 1 from public.guardianships where minor_id = me);
  return '{"ok":true}';
end;
$$;

/* ---------- What the app shows ---------- */

create function public.tutor_consent_view(p_minor uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('given', c.given, 'at', c.at, 'by', case when c.given_by is not null then coalesce(public.tutor_name(c.given_by), '') end,
    'own_due', c.given_by is not null and c.given and public.minor_band(p_minor) = 'teen')
  from public.consents c where c.user_id = p_minor and c.kind = 'health_storage' order by c.id desc limit 1;
$$;

create function public.tutor_people(p_minor uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', g.tutor_id, 'name', coalesce(public.tutor_name(g.tutor_id), ''), 'since', g.since) order by g.since, g.tutor_id), '[]')
  from public.guardianships g where g.minor_id = p_minor;
$$;

create function public.tutor_delete_view(m public.minors) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('at', m.delete_asked_at, 'by', coalesce(public.tutor_name(m.delete_asked_by), ''), 'from', public.minor_delete_from(m.user_id))
  where public.minor_delete_from(m.user_id) is not null;
$$;

-- Everything the caller may know, in one answer: whether it is open; me, if I am a Meedling (or was, and
-- have not said yet who stays); my Meedlings, one entry each; what happened.
create function public.tutors_state() returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when me.id is null then '{"open":false}'::jsonb else jsonb_build_object(
    'open', true,
    'me', (
      select jsonb_build_object('band', public.minor_band(m.user_id), 'age', public.age_on(m.birth, public.today_fr()), 'birth', m.birth,
        'ends_on', public.birthday_at(m.birth, 18), 'made', m.made, 'tutors', public.tutor_people(m.user_id),
        'consent', public.tutor_consent_view(m.user_id), 'deletion', public.tutor_delete_view(m))
      from public.minors m where m.user_id = me.id),
    'children', (
      select coalesce(jsonb_agg(jsonb_build_object('id', m.user_id, 'name', coalesce(public.tutor_name(m.user_id), ''), 'band', public.minor_band(m.user_id),
        'age', public.age_on(m.birth, public.today_fr()), 'birth', m.birth, 'ends_on', public.birthday_at(m.birth, 18), 'made', m.made,
        'opened', m.made = 'linked' or m.opened_at is not null, 'since', g.since, 'tutors', public.tutor_people(m.user_id),
        'consent', public.tutor_consent_view(m.user_id), 'deletion', public.tutor_delete_view(m)) order by g.since, m.user_id), '[]')
      from public.guardianships g join public.minors m on m.user_id = g.minor_id
      where g.tutor_id = me.id and public.is_minor(m.user_id)),
    'news', (
      select coalesce(jsonb_agg(jsonb_build_object('id', n.id, 'minor_id', n.minor_id, 'kind', n.kind, 'at', n.at,
        'minor', coalesce(n.note, public.tutor_name(n.minor_id), ''), 'actor_id', n.actor_id, 'actor', coalesce(public.tutor_name(n.actor_id), ''),
        'other', public.tutor_name(n.other_id)) order by n.id desc), '[]')
      from (select * from public.tutor_news where user_id = me.id order by id desc limit 100) n
      -- A child who turned 18 is no longer a tutor's business.
      where n.minor_id = me.id or n.kind = 'deleted' or public.tutor_of(me.id, n.minor_id)))
  end
  from (select public.tutor_me() as id) me;
$$;

-- For the push function, every minute: what someone else did, not yet 15 minutes old. push_log keeps each to one ring.
create function public.tutor_news_due() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', n.id, 'user_id', n.user_id, 'mine', n.user_id = n.minor_id, 'kind', n.kind,
    'minor', coalesce(n.note, public.tutor_name(n.minor_id), ''), 'actor', coalesce(public.tutor_name(n.actor_id), '')) order by n.id), '[]')
  from public.tutor_news n
  where public.tutors_open() and n.at > now() - interval '15 minutes' and n.user_id is distinct from n.actor_id
    and n.user_id <> all (public.hidden_accounts());
$$;

revoke all on function public.tutor_consent_view(uuid), public.tutor_people(uuid), public.tutor_delete_view(public.minors), public.tutor_news_due()
  from public, anon, authenticated;
grant execute on function public.tutor_news_due() to service_role;

revoke all on function public.meedling_code(uuid, boolean), public.minor_age(date), public.child_link_start(date, int, int), public.tutor_invite(uuid, boolean),
  public.tutor_code_accept(text, int), public.tutor_code_confirm(uuid, text), public.tutor_code_state(uuid), public.tutor_code_cancel(uuid),
  public.tutor_leave(uuid), public.minor_consent(uuid, boolean, int, int), public.minor_own_yes(int), public.minor_delete_ask(uuid),
  public.minor_delete_cancel(uuid), public.minor_delete_confirm(uuid, text), public.adult_answer(uuid, boolean), public.tutors_state()
  from public, anon;
grant execute on function public.meedling_code(uuid, boolean), public.minor_age(date), public.child_link_start(date, int, int), public.tutor_invite(uuid, boolean),
  public.tutor_code_accept(text, int), public.tutor_code_confirm(uuid, text), public.tutor_code_state(uuid), public.tutor_code_cancel(uuid),
  public.tutor_leave(uuid), public.minor_consent(uuid, boolean, int, int), public.minor_own_yes(int), public.minor_delete_ask(uuid),
  public.minor_delete_cancel(uuid), public.minor_delete_confirm(uuid, text), public.adult_answer(uuid, boolean), public.tutors_state()
  to authenticated;

revoke all on function public.minors_before_write(), public.minors_before_delete(), public.guardianships_before_insert(), public.guardianships_before_delete(),
  public.guardianships_tell(), public.tutor_statements_append_only(), public.shares_minor_check(), public.invites_minor_check(),
  public.consents_minor(), public.consents_minor_tell() from public, anon, authenticated;

/* ---------- What the migrations just before this one added ---------- */

-- Added around their functions as they are, and only where they exist: this file also works without them.
do $do$
begin
  -- 20270103000000_connect.sql: a minor is never found nearby, by a tag or by a code, and never asks that way.
  if to_regprocedure('public.connect_open_to(uuid,uuid)') is not null then
    alter function public.connect_open_to(uuid, uuid) rename to connect_open_to_before_tutors;
    create function public.connect_open_to(p_sender uuid, p_receiver uuid) returns boolean
    language sql stable security definer set search_path = '' as $$
      select public.connect_open_to_before_tutors(p_sender, p_receiver) and not public.is_minor(p_sender) and not public.is_minor(p_receiver);
    $$;
    revoke all on function public.connect_open_to_before_tutors(uuid, uuid), public.connect_open_to(uuid, uuid) from public, anon, authenticated;
  end if;
  -- 20270105000000_circle_reliable.sql: a share that ended links nobody any more.
  if to_regprocedure('public.checkin_link(uuid,uuid)') is not null then
    alter function public.checkin_link(uuid, uuid) rename to checkin_link_before_tutors;
    create function public.checkin_link(p_a uuid, p_b uuid) returns void
    language plpgsql security definer set search_path = '' as $$
    begin
      perform public.checkin_link_before_tutors(p_a, p_b);
      if not exists (select 1 from public.shares s where p_a in (s.owner_id, s.member_id) and p_b in (s.owner_id, s.member_id) and public.share_open(s.ends_at)) then
        raise exception 'not_linked' using errcode = '42501';
      end if;
    end;
    $$;
    revoke all on function public.checkin_link_before_tutors(uuid, uuid), public.checkin_link(uuid, uuid) from public, anon, authenticated;
  end if;
  if to_regprocedure('public.circle_silent()') is not null then
    alter function public.circle_silent() rename to circle_silent_before_tutors;
    create function public.circle_silent() returns setof uuid
    language sql stable security definer set search_path = '' as $$
      select w.id from public.circle_silent_before_tutors() w (id)
      where w.id = (select auth.uid())
        or exists (select 1 from public.shares s where s.owner_id = w.id and s.member_id = (select auth.uid()) and public.share_open(s.ends_at));
    $$;
    revoke all on function public.circle_silent_before_tutors() from public, anon, authenticated;
    revoke all on function public.circle_silent() from public, anon;
    grant execute on function public.circle_silent() to authenticated;
  end if;
end;
$do$;

/* ---------- A copy of what is online (GDPR art. 15 and 20) ---------- */

-- Wrapped, so that whatever the version before it exports stays. Nothing is added for someone it doesn't concern.
alter function public.export_stored() rename to export_stored_before_tutors;
revoke all on function public.export_stored_before_tutors() from public, anon, authenticated;
create function public.export_stored() returns jsonb
language sql stable security definer set search_path = '' as $$
  select public.export_stored_before_tutors() || coalesce((
    select jsonb_build_object('tutors', jsonb_build_object(
      'minor', (select to_jsonb(m) - 'user_id' from public.minors m where m.user_id = me.id),
      'guardianships', (select coalesce(jsonb_agg(to_jsonb(g) order by g.since), '[]') from public.guardianships g where me.id in (g.minor_id, g.tutor_id)),
      'statements', (select coalesce(jsonb_agg(to_jsonb(s) - 'id' order by s.id), '[]') from public.tutor_statements s where me.id in (s.minor_id, s.by_id)),
      'consents_given_for', (select coalesce(jsonb_agg(to_jsonb(c) - 'id' order by c.id), '[]') from public.consents c where c.given_by = me.id),
      'news', (select coalesce(jsonb_agg(to_jsonb(n) - 'id' - 'user_id' order by n.id), '[]') from public.tutor_news n where n.user_id = me.id)))
    where exists (select 1 from public.minors where user_id = me.id)
      or exists (select 1 from public.guardianships where tutor_id = me.id)
      or exists (select 1 from public.tutor_statements where by_id = me.id)
      or exists (select 1 from public.tutor_news where user_id = me.id)), '{}'::jsonb)
  from (select auth.uid() as id) me
  where me.id is not null;
$$;
revoke all on function public.export_stored() from public, anon;
grant execute on function public.export_stored() to authenticated;
