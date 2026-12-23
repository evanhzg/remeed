-- Messages that never get lost, "Tout va bien ?", and phones gone silent (docs/SHARING.md).
-- Checked by supabase/tests/circle_reliable.sql. <project-ref> is replaced when applied.
--
-- 1. A message may carry the id its device gave it: sent again after a lost answer, it is the same row
--    and is refused as a duplicate, never posted twice.
-- 2. checkins: a question between two people linked by a share, and its answer. Both read it, nobody
--    else. Written by the functions below only. Kept 7 days.
-- 3. push_silence: since when an account has had no device that can be notified. Nothing else about them.

/* ---------- 1. Messages with their device's id ---------- */

grant insert (id) on public.messages to authenticated;

-- The same with two more, both optional: an app not updated yet calls it as before. p_author: who wrote
-- it. If the device changed account in between, nothing is posted in the other one's name.
drop function public.send_photo(uuid, text, text, text, int, int, timestamptz);
create function public.send_photo(p_owner uuid, p_thread text, p_body text, p_data text, p_width int, p_height int, p_remind_at timestamptz default null, p_id uuid default null, p_author uuid default null)
returns uuid
language plpgsql security invoker set search_path = '' as $$
declare
  v uuid := coalesce(p_id, gen_random_uuid());
begin
  if p_author is not null and p_author is distinct from (select auth.uid()) then
    raise exception 'other_account' using errcode = '42501';
  end if;
  insert into public.messages (id, owner_id, thread, author_id, body, remind_at, photo)
  values (v, p_owner, p_thread, (select auth.uid()), btrim(coalesce(p_body, '')), p_remind_at, true);
  insert into public.message_photos (message_id, data, width, height) values (v, p_data, p_width, p_height);
  return v;
end;
$$;
revoke all on function public.send_photo(uuid, text, text, text, int, int, timestamptz, uuid, uuid) from public, anon;
grant execute on function public.send_photo(uuid, text, text, text, int, int, timestamptz, uuid, uuid) to authenticated;

/* ---------- 2. "Tout va bien ?" ---------- */

create table public.checkins (
  id uuid primary key default gen_random_uuid(),
  -- ask: other_id asked person_id. tell: person_id told other_id, without being asked (or, for a call
  -- for help, because person_id had chosen them beforehand).
  kind text not null check (kind in ('ask', 'tell')),
  -- Whose well-being it is about: they answer, and it rests on their consent.
  person_id uuid not null references auth.users (id) on delete cascade,
  other_id uuid not null references auth.users (id) on delete cascade,
  state text check (state in ('ok', 'help')),
  note text check (char_length(note) between 1 and 200),
  asked_at timestamptz not null default now(),
  -- Really seen by a phone of person_id: its service worker, or the app, said so.
  arrived_at timestamptz,
  answered_at timestamptz,
  check (person_id <> other_id),
  check ((state is null) = (answered_at is null)),
  check (kind = 'ask' or state is not null),
  check (note is null or state is not null)
);
-- One open question from one person to another, whoever tries twice at once.
create unique index checkins_open_idx on public.checkins (person_id, other_id) where kind = 'ask' and answered_at is null;
create index checkins_person_idx on public.checkins (person_id, asked_at desc);
create index checkins_other_idx on public.checkins (other_id, asked_at desc);
create index checkins_age_idx on public.checkins (asked_at);

alter table public.checkins enable row level security;
-- Old ones are out of sight at once, even before the night's clean-up.
create policy "checkins: the two people" on public.checkins for select to authenticated
  using ((select auth.uid()) in (person_id, other_id) and asked_at > now() - interval '7 days');
create policy "dev accounts stay on dev" on public.checkins as restrictive for all to authenticated
  using (person_id <> all ((select public.hidden_accounts())::uuid[]) and other_id <> all ((select public.hidden_accounts())::uuid[]));
revoke all on public.checkins from anon, authenticated;
grant select on public.checkins to authenticated;

-- "No notification for other_id's questions and good news". Theirs alone to read: the other isn't told.
create table public.checkin_mutes (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  other_id uuid not null references auth.users (id) on delete cascade,
  primary key (user_id, other_id),
  check (user_id <> other_id)
);
alter table public.checkin_mutes enable row level security;
create policy "checkin mutes: read own" on public.checkin_mutes for select to authenticated using ((select auth.uid()) = user_id);
create policy "checkin mutes: add own" on public.checkin_mutes for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "checkin mutes: remove own" on public.checkin_mutes for delete to authenticated using ((select auth.uid()) = user_id);
create policy "dev accounts stay on dev" on public.checkin_mutes as restrictive for all to authenticated
  using (user_id <> all ((select public.hidden_accounts())::uuid[]) and other_id <> all ((select public.hidden_accounts())::uuid[]));
revoke all on public.checkin_mutes from anon, authenticated;
grant select, delete, insert (user_id, other_id) on public.checkin_mutes to authenticated;

-- Who else hears "J'ai besoin d'aide", chosen beforehand among the people one shares with. The key to
-- the share: someone removed from the circle, or who leaves it, is no longer told.
create table public.checkin_helpers (
  owner_id uuid not null default auth.uid(),
  member_id uuid not null,
  primary key (owner_id, member_id),
  foreign key (owner_id, member_id) references public.shares (owner_id, member_id) on delete cascade
);
alter table public.checkin_helpers enable row level security;
create policy "checkin helpers: read own" on public.checkin_helpers for select to authenticated using ((select auth.uid()) = owner_id);
create policy "checkin helpers: add own" on public.checkin_helpers for insert to authenticated with check ((select auth.uid()) = owner_id);
create policy "checkin helpers: remove own" on public.checkin_helpers for delete to authenticated using ((select auth.uid()) = owner_id);
create policy "dev accounts stay on dev" on public.checkin_helpers as restrictive for all to authenticated
  using (owner_id <> all ((select public.hidden_accounts())::uuid[]) and member_id <> all ((select public.hidden_accounts())::uuid[]));
revoke all on public.checkin_helpers from anon, authenticated;
grant select, delete, insert (owner_id, member_id) on public.checkin_helpers to authenticated;
create trigger checkin_helpers_need_consent before insert on public.checkin_helpers
for each row execute function public.need_consent('owner_id');

-- Both are linked by a share, in either direction. Locked, so that a share being withdrawn right now
-- takes what is written here with it (shares_drop_checkins).
create function public.checkin_link(p_a uuid, p_b uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_a is null or p_b is null or array[p_a, p_b] && public.hidden_accounts() then
    raise exception 'not_linked' using errcode = '42501';
  end if;
  perform 1 from public.shares s
  where (s.owner_id = p_a and s.member_id = p_b) or (s.owner_id = p_b and s.member_id = p_a)
  for share;
  if not found then
    raise exception 'not_linked' using errcode = '42501';
  end if;
end;
$$;
revoke all on function public.checkin_link(uuid, uuid) from public, anon, authenticated;

-- "Tout va bien ?" The question says nothing about the person's health, so it needs no consent; their
-- answer does. Asked again while it is open: the same one. After an hour unanswered, a new one replaces it.
create function public.checkin_ask(p_person uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  v public.checkins;
begin
  if me is null or p_person is null or p_person = me then
    raise exception 'not_linked' using errcode = '42501';
  end if;
  perform public.checkin_link(me, p_person);
  -- One at a time per person asking, so the count below holds.
  perform pg_advisory_xact_lock(hashtextextended('checkin:' || me, 0));
  select * into v from public.checkins c
  where c.person_id = p_person and c.other_id = me and c.kind = 'ask' and c.answered_at is null for update;
  if found and v.asked_at > now() - interval '1 hour' then
    return v.id;
  end if;
  if (select count(*) from public.checkins c where c.other_id = me and c.kind = 'ask' and c.asked_at > now() - interval '1 hour') >= 6 then
    raise exception 'too_many' using errcode = 'P0001';
  end if;
  delete from public.checkins c where c.person_id = p_person and c.other_id = me and c.kind = 'ask' and c.answered_at is null;
  insert into public.checkins (kind, person_id, other_id) values ('ask', p_person, me) returning * into v;
  return v.id;
end;
$$;

-- The answer, for the app (auth.uid) and for the notification's buttons (reminder-action, which has
-- checked the token). 'ok': written. 'already': nothing to change. 'gone': no such question any more.
-- After "Oui, tout va bien", "J'ai besoin d'aide" is still possible; a call for help is never taken back.
create function public.checkin_answer_as(p_me uuid, p_id uuid, p_state text, p_note text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v public.checkins;
  words text := nullif(left(btrim(coalesce(p_note, '')), 200), '');
begin
  if p_state is null or p_state not in ('ok', 'help') then
    raise exception 'invalid' using errcode = '22023';
  end if;
  select * into v from public.checkins c
  where c.id = p_id and c.person_id = p_me and c.kind = 'ask' and c.asked_at > now() - interval '7 days' for update;
  if not found then
    return 'gone';
  end if;
  perform public.storage_check(p_me);
  if v.state = p_state or v.state = 'help' then
    return 'already';
  end if;
  update public.checkins
  set state = p_state, note = words, answered_at = now(), arrived_at = coalesce(arrived_at, now())
  where id = v.id;
  if p_state = 'help' then
    insert into public.checkins (kind, person_id, other_id, state, note, answered_at)
    select 'tell', p_me, h.member_id, 'help', words, now()
    from public.checkin_helpers h
    where h.owner_id = p_me and h.member_id <> v.other_id and h.member_id <> all (public.hidden_accounts());
  end if;
  return 'ok';
end;
$$;
revoke all on function public.checkin_answer_as(uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function public.checkin_answer_as(uuid, uuid, text, text) to service_role;

create function public.checkin_answer(p_id uuid, p_state text, p_note text default null) returns text
language sql security definer set search_path = '' as $$
  select public.checkin_answer_as((select auth.uid()), p_id, p_state, p_note);
$$;

-- "Tout va bien", without being asked, to the people chosen. Returns how many.
create function public.checkin_tell(p_to uuid[], p_note text default null) returns int
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  who uuid[] := array(select distinct u from unnest(p_to) u where u is not null and u <> auth.uid());
  one uuid;
begin
  if me is null or cardinality(who) = 0 or cardinality(who) > 20 then
    raise exception 'not_linked' using errcode = '42501';
  end if;
  foreach one in array who loop
    perform public.checkin_link(me, one);
  end loop;
  perform public.storage_check(me);
  perform pg_advisory_xact_lock(hashtextextended('checkin:' || me, 0));
  -- One call is one time, however many people it reaches.
  if (select count(distinct c.asked_at) from public.checkins c
      where c.person_id = me and c.kind = 'tell' and c.state = 'ok' and c.asked_at > now() - interval '1 hour') >= 6 then
    raise exception 'too_many' using errcode = 'P0001';
  end if;
  insert into public.checkins (kind, person_id, other_id, state, note, answered_at)
  select 'tell', me, u, 'ok', nullif(left(btrim(coalesce(p_note, '')), 200), ''), now() from unnest(who) u;
  return cardinality(who);
end;
$$;

-- My app has the questions on screen: they did arrive on a phone.
create function public.checkin_arrived() returns void
language sql security definer set search_path = '' as $$
  update public.checkins set arrived_at = now()
  where person_id = (select auth.uid()) and kind = 'ask' and arrived_at is null and asked_at > now() - interval '7 days';
$$;

revoke all on function public.checkin_ask(uuid), public.checkin_answer(uuid, text, text), public.checkin_tell(uuid[], text), public.checkin_arrived() from public, anon;
grant execute on function public.checkin_ask(uuid), public.checkin_answer(uuid, text, text), public.checkin_tell(uuid[], text), public.checkin_arrived() to authenticated;

-- No share left between two people: nothing of this stays between them.
create function public.shares_drop_checkins() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.shares s where s.owner_id = old.member_id and s.member_id = old.owner_id) then
    delete from public.checkins c
    where (c.person_id = old.owner_id and c.other_id = old.member_id) or (c.person_id = old.member_id and c.other_id = old.owner_id);
    delete from public.checkin_mutes m
    where (m.user_id = old.owner_id and m.other_id = old.member_id) or (m.user_id = old.member_id and m.other_id = old.owner_id);
  end if;
  return null;
end;
$$;
revoke all on function public.shares_drop_checkins() from public, anon, authenticated;
create trigger shares_drop_checkins after delete on public.shares
for each row execute function public.shares_drop_checkins();

-- Sent at once, like a message (20261218010000_chat_push.sql); the run every minute is the backup.
create function public.checkins_push() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  begin
    perform net.http_post(
      url := 'https://<project-ref>.supabase.co/functions/v1/push',
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret',
        (select decrypted_secret from vault.decrypted_secrets where name = 'push_cron_secret')),
      body := jsonb_build_object('checkin', new.id),
      timeout_milliseconds := 30000
    );
  exception when others then
    raise warning 'checkin push failed: %', sqlerrm;
  end;
  return null;
end;
$$;
revoke all on function public.checkins_push() from public, anon, authenticated;
create trigger checkins_push after insert or update of state on public.checkins
for each row execute function public.checkins_push();

-- Kept 7 days. A job of its own: 'remeed-cleanup' (20261222000000_hardening.sql) is left as it is.
create function public.checkins_cleanup() returns void
language sql security definer set search_path = '' as $$
  delete from public.checkins where asked_at < now() - interval '7 days';
$$;
revoke all on function public.checkins_cleanup() from public, anon, authenticated;
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('remeed-cleanup-checkins', '27 3 * * *', 'select public.checkins_cleanup()');
  end if;
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'checkins') then
    alter publication supabase_realtime add table public.checkins;
  end if;
end;
$$;

/* ---------- 3. A phone gone silent ---------- */

-- Set by the push function when the browser's push service refuses this device, cleared by the next one
-- that goes through. (A device it says is gone, 404 or 410, is deleted, as before.)
alter table public.push_subscriptions add column refused_at timestamptz;

create table public.push_silence (
  user_id uuid primary key references auth.users (id) on delete cascade,
  since timestamptz not null default now()
);
alter table public.push_silence enable row level security;
-- No policy: read through circle_silent only.
revoke all on public.push_silence from anon, authenticated;

create function public.push_reaches(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.push_subscriptions s where s.user_id = p_user and s.refused_at is null);
$$;
revoke all on function public.push_reaches(uuid) from public, anon, authenticated;

create function public.push_silence_keep() returns trigger
language plpgsql volatile security definer set search_path = '' as $$
declare
  u uuid;
  who uuid[];
begin
  if tg_op = 'INSERT' then who := array[new.user_id];
  elsif tg_op = 'DELETE' then who := array[old.user_id];
  else who := array[old.user_id, new.user_id];
  end if;
  foreach u in array who loop
    if public.push_reaches(u) then
      delete from public.push_silence where user_id = u;
    elsif exists (select 1 from auth.users where id = u) then
      insert into public.push_silence (user_id) values (u) on conflict do nothing;
    end if;
  end loop;
  return null;
end;
$$;
revoke all on function public.push_silence_keep() from public, anon, authenticated;
create trigger push_silence_keep after insert or delete or update of refused_at, user_id on public.push_subscriptions
for each row execute function public.push_silence_keep();

-- Which people's phones can't be notified, for those who count on it: the owner shares their reminders
-- with me, or chose me on a reminder left undone. Never which device, nor why.
-- Oneself comes first: at once, when someone would be told; the others after 2 hours, time to fix it.
create function public.circle_silent() returns setof uuid
language sql stable security definer set search_path = '' as $$
  with told as (
    select s.owner_id, s.member_id from public.shares s
    where (select auth.uid()) in (s.owner_id, s.member_id)
      and s.owner_id <> all (public.hidden_accounts()) and s.member_id <> all (public.hidden_accounts())
      and ('reminders' = any (s.scopes) or exists (
        select 1 from public.records r
        where r.user_id = s.owner_id and r.store = 'reminder' and not r.deleted
          and r.data ->> 'insist' = 'true' and r.data -> 'alert' ? s.member_id::text))
  )
  select distinct t.owner_id from told t
  where not public.push_reaches(t.owner_id)
    and (t.owner_id = (select auth.uid())
      or not exists (select 1 from public.push_silence q where q.user_id = t.owner_id and q.since > now() - interval '2 hours'));
$$;
revoke all on function public.circle_silent() from public, anon;
grant execute on function public.circle_silent() to authenticated;

-- Of the people my call for help went to this last day, those with no device that can be notified: told
-- to me at once, so that I call. Nothing about anyone else, never which device, nor why.
create function public.checkin_unreached() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select distinct c.other_id from public.checkins c
  where c.person_id = (select auth.uid()) and c.state = 'help' and c.answered_at > now() - interval '1 day'
    and c.other_id <> all (public.hidden_accounts())
    and not public.push_reaches(c.other_id);
$$;
revoke all on function public.checkin_unreached() from public, anon;
grant execute on function public.checkin_unreached() to authenticated;

/* ---------- Consent, and the copy of what is online ---------- */

-- Added around the functions as they are, not by writing them out again: other migrations of the same
-- days add to them too, and none may undo another. One that writes a function whole must keep these.

-- "Ne plus stocker en ligne": how I said I was, to whoever it was. Helpers and what was left go with the
-- shares. consent_withdraw writes its "no" in the same transaction, last.
create function public.checkins_after_no() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.kind = 'health_storage' and not new.given then
    delete from public.checkins where person_id = new.user_id;
  end if;
  return null;
end;
$$;
revoke all on function public.checkins_after_no() from public, anon, authenticated;
create trigger checkins_after_no after insert on public.consents
for each row execute function public.checkins_after_no();

alter function public.consent_state() rename to consent_state_before_checkins;
revoke all on function public.consent_state_before_checkins() from public, anon, authenticated;
create function public.consent_state() returns jsonb
language sql stable security definer set search_path = '' as $$
  select s.j || jsonb_build_object('stored', (s.j ->> 'stored')::boolean
    or exists (select 1 from public.checkins c where c.person_id = (select auth.uid()) and c.answered_at is not null))
  from (select public.consent_state_before_checkins() as j) s;
$$;
revoke all on function public.consent_state() from public, anon;
grant execute on function public.consent_state() to authenticated;

alter function public.export_stored() rename to export_stored_before_checkins;
revoke all on function public.export_stored_before_checkins() from public, anon, authenticated;
create function public.export_stored() returns jsonb
language sql stable security definer set search_path = '' as $$
  select public.export_stored_before_checkins() || jsonb_build_object(
    'checkins', (select coalesce(jsonb_agg(to_jsonb(k) order by k.asked_at), '[]') from public.checkins k where me.id in (k.person_id, k.other_id)),
    'checkin_mutes', (select coalesce(jsonb_agg(m.other_id), '[]') from public.checkin_mutes m where m.user_id = me.id),
    'checkin_helpers', (select coalesce(jsonb_agg(h.member_id), '[]') from public.checkin_helpers h where h.owner_id = me.id),
    'no_device_since', (select q.since from public.push_silence q where q.user_id = me.id))
  from (select auth.uid() as id) me
  where me.id is not null;
$$;
revoke all on function public.export_stored() from public, anon;
grant execute on function public.export_stored() to authenticated;
