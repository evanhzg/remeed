-- Health data is stored online only for someone who explicitly agreed to it (GDPR art. 9(2)(a)
-- and 7). This keeps the proof of each answer, lets a person give, withdraw and export, and puts
-- the checks in place.
--
-- Safe with the app that was live before it: while an account has not answered, storage goes on
-- as before (public.storage_allowed answers yes). An account that said NO is refused from now on,
-- whoever writes. 20261230010000_consent_required.sql then refuses accounts that never answered:
-- apply it once people had time to. Checked by supabase/tests/consent.sql.

/* ---------- The proof ---------- */

create table public.consents (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null default 'health_storage' check (kind in ('health_storage')),
  -- Which text was on the screen (CONSENT_VERSION in lib/consentText.ts; git keeps each one).
  version int not null check (version between 1 and 1000),
  given boolean not null,
  at timestamptz not null default clock_timestamp()
);
create index consents_user_idx on public.consents (user_id, kind, id desc);

-- Append-only, for everyone: a line is never changed, and goes only with its account.
create function public.consents_append_only() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' and not exists (select 1 from auth.users where id = old.user_id) then
    return old; -- the account is being deleted
  end if;
  raise exception 'consents is append-only' using errcode = '42501';
end;
$$;
revoke all on function public.consents_append_only() from public, anon, authenticated;
create trigger consents_append_only before update or delete on public.consents
for each row execute function public.consents_append_only();

alter table public.consents enable row level security;
create policy "consents: read own" on public.consents for select to authenticated using ((select auth.uid()) = user_id);
-- Written by consent_give and consent_withdraw only, which set the person and the time themselves.
revoke all on public.consents from anon, authenticated, service_role;
grant select on public.consents to authenticated, service_role;

/* ---------- May this account's data be stored? ---------- */

-- The oldest text still valid. A materially new text raises it, in a migration of its own.
create function public.consent_min_version() returns int
language sql immutable set search_path = '' as $$ select 1 $$;

-- The last answer decides. No answer yet: allowed, until 20261230010000_consent_required.sql.
create function public.storage_allowed(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select c.given and c.version >= public.consent_min_version()
    from public.consents c
    where c.user_id = p_user and c.kind = 'health_storage'
    order by c.id desc limit 1), true);
$$;
revoke all on function public.storage_allowed(uuid) from public, anon, authenticated;
grant execute on function public.storage_allowed(uuid) to service_role;

-- The same for several, for the functions that run on a timer.
create function public.storage_allowed_among(p_users uuid[]) returns setof uuid
language sql stable security definer set search_path = '' as $$
  select u from unnest(p_users) u where public.storage_allowed(u);
$$;
revoke all on function public.storage_allowed_among(uuid[]) from public, anon, authenticated;
grant execute on function public.storage_allowed_among(uuid[]) to service_role;

-- Raises, never skips in silence: a device that believes a change was stored would not send it again.
-- The shared lock makes a write under way and a withdrawal wait for each other, so that nothing
-- lands just after everything was deleted.
create function public.storage_check(p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock_shared(hashtextextended('consent:' || p_user, 0));
  if not public.storage_allowed(p_user) then
    raise exception 'consent_required' using errcode = 'P0001';
  end if;
end;
$$;
revoke all on function public.storage_check(uuid) from public, anon, authenticated;

/* ---------- The checks, table by table ---------- */

-- Records, apart from records_before_write (which keeps its own guards and runs first).
create function public.records_need_consent() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- Deleting a stored record adds nothing.
  if new.data is null and (tg_op = 'UPDATE' or exists (
    select 1 from public.records r where r.user_id = new.user_id and r.store = new.store and r.id = new.id)) then
    return new;
  end if;
  perform public.storage_check(new.user_id);
  return new;
end;
$$;
create trigger records_need_consent before insert or update on public.records
for each row execute function public.records_need_consent();

-- Other tables: the column named in the trigger says whose data it is.
create function public.need_consent() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public.storage_check((to_jsonb(new) ->> tg_argv[0])::uuid);
  return new;
end;
$$;
-- Not push_subscriptions: the address of a device says nothing about health, the person asks for it
-- with a tap, and someone who only helps in a circle is told of that person's reminders, which rest
-- on that person's consent. Without consent nothing of one's own is stored, so nothing of it rings.
create trigger widget_tokens_need_consent before insert on public.widget_tokens
for each row execute function public.need_consent('user_id');
create trigger invites_need_consent before insert on public.invites
for each row execute function public.need_consent('owner_id');
create trigger sensor_links_need_consent before insert on public.sensor_links
for each row execute function public.need_consent('user_id');
create trigger carelink_links_need_consent before insert on public.carelink_links
for each row execute function public.need_consent('user_id');
-- A link begun or lost before, now connected.
create trigger sensor_links_reconnect_need_consent before update on public.sensor_links
for each row when (new.status = 'connected' and old.status <> 'connected') execute function public.need_consent('user_id');
create trigger carelink_links_reconnect_need_consent before update on public.carelink_links
for each row when (new.status = 'connected' and old.status <> 'connected') execute function public.need_consent('user_id');
-- A discussion is about its owner's space: the owner's consent counts, whoever writes.
create trigger messages_need_consent before insert or update of body on public.messages
for each row execute function public.need_consent('owner_id');
create trigger message_marks_need_consent before insert on public.message_marks
for each row execute function public.need_consent('owner_id');
create trigger thread_follows_need_consent before insert on public.thread_follows
for each row execute function public.need_consent('owner_id');

create function public.message_photos_need_consent() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public.storage_check((select owner_id from public.messages where id = new.message_id));
  return new;
end;
$$;
create trigger message_photos_need_consent before insert on public.message_photos
for each row execute function public.message_photos_need_consent();

revoke all on function public.records_need_consent(), public.need_consent(), public.message_photos_need_consent() from public, anon, authenticated;

/* ---------- What the app calls ---------- */

-- My last answer, when I last said no, and whether anything of mine that needs consent is online.
create function public.consent_state() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'given', l.given,
    'version', l.version,
    'at', l.at,
    'withdrawn_at', (select max(c.at) from public.consents c where c.user_id = me.id and c.kind = 'health_storage' and not c.given),
    'stored',
      exists (select 1 from public.records where user_id = me.id and data is not null)
      or exists (select 1 from public.carelink_links where user_id = me.id)
      or exists (select 1 from public.sensor_links where user_id = me.id)
      or exists (select 1 from public.widget_tokens where user_id = me.id)
      or exists (select 1 from public.messages where owner_id = me.id or author_id = me.id)
      or exists (select 1 from public.invites where owner_id = me.id)
      or exists (select 1 from public.shares where owner_id = me.id))
  from (select auth.uid() as id) me
  left join lateral (
    select c.given, c.version, c.at from public.consents c
    where c.user_id = me.id and c.kind = 'health_storage' order by c.id desc limit 1) l on true
  where me.id is not null;
$$;
revoke all on function public.consent_state() from public, anon;
grant execute on function public.consent_state() to authenticated;

-- "J'accepte": for the caller only, at the server's time.
create function public.consent_give(p_version int) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  last public.consents;
begin
  if me is null then
    raise exception 'not_signed_in' using errcode = '42501';
  end if;
  if p_version is null or p_version < public.consent_min_version() then
    raise exception 'old_text' using errcode = 'P0001'; -- an app that still shows an older text
  end if;
  perform pg_advisory_xact_lock(hashtextextended('consent:' || me, 0));
  select * into last from public.consents where user_id = me and kind = 'health_storage' order by id desc limit 1;
  if last.id is null or not last.given or last.version <> p_version then
    insert into public.consents (user_id, version, given) values (me, p_version, true);
  end if;
  return public.consent_state();
end;
$$;
revoke all on function public.consent_give(int) from public, anon;
grant execute on function public.consent_give(int) to authenticated;

-- Other people's notification log names this account in its keys ('circle:<owner>:…').
create function public.forget_traces(p_user uuid) returns void
language sql security definer set search_path = '' as $$
  delete from public.push_log where position(p_user::text in key) > 0;
$$;
revoke all on function public.forget_traces(uuid) from public, anon, authenticated;
grant execute on function public.forget_traces(uuid) to service_role;

-- "Garder sur cet appareil" or "Ne plus stocker en ligne": the answer is kept, and everything stored
-- for the caller goes, all of it or nothing (one transaction). What goes is what deleting the
-- account removes, except the account itself: its name and colour, the circles of others it
-- belongs to, a plan and its payments, and this log. The addresses of its devices stay only for
-- someone in the circle of another person, whose reminders they may be told of.
create function public.consent_withdraw(p_version int) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  last public.consents;
  helps boolean;
begin
  if me is null then
    raise exception 'not_signed_in' using errcode = '42501';
  end if;
  -- Waits for the writes under way; those that come after are refused.
  perform pg_advisory_xact_lock(hashtextextended('consent:' || me, 0));

  delete from public.sensor_links where user_id = me;
  delete from public.sensor_tries where user_id = me;
  delete from public.carelink_links where user_id = me;
  helps := exists (select 1 from public.shares where member_id = me);
  if not helps then
    delete from public.push_subscriptions where user_id = me;
  end if;
  -- What was already told about others stays with the addresses, or it would ring twice.
  delete from public.push_log where user_id = me and not (helps and key like 'circle:%');
  perform public.forget_traces(me);
  delete from public.widget_tokens where user_id = me;
  delete from public.invites where owner_id = me;
  delete from public.shares where owner_id = me;
  -- The discussions of my space, and what I wrote in others'; photos and marks go with their message.
  delete from public.messages where owner_id = me or author_id = me;
  delete from public.message_marks where owner_id = me or by_id = me;
  delete from public.thread_follows where owner_id = me;
  delete from public.records where user_id = me;

  select * into last from public.consents where user_id = me and kind = 'health_storage' order by id desc limit 1;
  if last.id is null or last.given then
    insert into public.consents (user_id, version, given) values (me, p_version, false);
  end if;
  return public.consent_state();
end;
$$;
revoke all on function public.consent_withdraw(int) from public, anon;
grant execute on function public.consent_withdraw(int) to authenticated;

/* ---------- A copy of what is online (GDPR art. 15 and 20) ---------- */

-- Everything but the records and the photos, which the app reads apart (they can be large).
-- Never a secret: no sensor password or token, no push key, no hash of a code.
create function public.export_stored() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'account', (select jsonb_build_object('email', u.email, 'created_at', u.created_at) from auth.users u where u.id = me.id),
    'profile', (select to_jsonb(p) - 'user_id' from public.profiles p where p.user_id = me.id),
    'consents', (select coalesce(jsonb_agg(to_jsonb(c) - 'user_id' - 'id' order by c.id), '[]') from public.consents c where c.user_id = me.id),
    'shares', (select coalesce(jsonb_agg(to_jsonb(s) order by s.created_at), '[]') from public.shares s where me.id in (s.owner_id, s.member_id)),
    'invites', (select coalesce(jsonb_agg(to_jsonb(i) - 'code_hash' order by i.created_at), '[]') from public.invites i where i.owner_id = me.id),
    'messages', (select coalesce(jsonb_agg(to_jsonb(m) order by m.created_at), '[]') from public.messages m where me.id in (m.owner_id, m.author_id)),
    'message_marks', (select coalesce(jsonb_agg(to_jsonb(k) order by k.created_at), '[]') from public.message_marks k where me.id in (k.owner_id, k.by_id)),
    'thread_follows', (select coalesce(jsonb_agg(to_jsonb(f) order by f.created_at), '[]') from public.thread_follows f where f.user_id = me.id),
    'push_subscriptions', (select coalesce(jsonb_agg(to_jsonb(s) - 'p256dh' - 'auth' order by s.created_at), '[]') from public.push_subscriptions s where s.user_id = me.id),
    'notifications_sent', (select coalesce(jsonb_agg(to_jsonb(l) - 'user_id' order by l.sent_at), '[]') from public.push_log l where l.user_id = me.id),
    'widgets', (select coalesce(jsonb_agg(to_jsonb(w) - 'hash' order by w.created_at), '[]') from public.widget_tokens w where w.user_id = me.id),
    'sensor_link', (select to_jsonb(s) - 'secret' - 'link_id' from public.sensor_links s where s.user_id = me.id),
    'carelink_link', (select jsonb_build_object('status', c.status, 'username', c.username, 'role', c.role, 'tz', c.tz, 'last_fetch_at', c.last_fetch_at, 'last_reading_at', c.last_reading_at) from public.carelink_links c where c.user_id = me.id),
    'plan', (select to_jsonb(p) - 'user_id' from public.plans p where p.user_id = me.id),
    'payments', (select coalesce(jsonb_agg(jsonb_build_object('amount', p.amount, 'currency', p.currency, 'created_at', p.created_at, 'refunded_at', p.refunded_at) order by p.created_at), '[]') from public.payments p where p.user_id = me.id))
  from (select auth.uid() as id) me
  where me.id is not null;
$$;
revoke all on function public.export_stored() from public, anon;
grant execute on function public.export_stored() to authenticated;

-- A photo of my space, or one I sent, even in a circle I have left.
create function public.export_photo(p_message uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('data', p.data, 'width', p.width, 'height', p.height)
  from public.message_photos p join public.messages m on m.id = p.message_id
  where p.message_id = p_message and (select auth.uid()) in (m.owner_id, m.author_id);
$$;
revoke all on function public.export_photo(uuid) from public, anon;
grant execute on function public.export_photo(uuid) to authenticated;
