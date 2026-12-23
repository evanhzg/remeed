-- Instant connection: two people side by side or on the phone (docs/SHARING.md, "Connexion directe").
-- The receiver makes themselves available for 5 minutes; the sender, whose data it is, finds them by
-- QR code, @tag or nearby and asks; the receiver accepts and reads out a code; the sender types it.
-- Only then is there a share, inserted like claim_invite does, so with the same triggers and limits.
--
-- Nobody reads or writes these tables from the app: every step is a function that takes the person
-- from auth.uid() and the time from the server. They answer {"error": …} rather than raise, so that
-- what was counted (searches, wrong codes) stays counted.
-- Checked by supabase/tests/connect.sql.

/* ---------- Tables ---------- */

-- Chosen, and findable only while its owner is available.
create table public.connect_tags (
  user_id uuid primary key references auth.users (id) on delete cascade,
  tag text not null unique check (tag ~ '^[a-z0-9_]{3,20}$'),
  since timestamptz not null default now()
);

-- A tag given up is held for 30 days, so that nobody is mistaken for someone else. Without its
-- account once that is deleted.
create table public.connect_tags_freed (
  tag text primary key,
  user_id uuid references auth.users (id) on delete set null,
  freed_at timestamptz not null default now()
);
create index connect_tags_freed_user_idx on public.connect_tags_freed (user_id);

-- "Me rendre disponible". The token is what the QR code holds. The position, only if the person asked
-- to be found nearby, is rounded to 0.001 degree (about 100 m) on the phone, and here again by its type.
create table public.connect_available (
  user_id uuid primary key references auth.users (id) on delete cascade,
  token uuid not null unique default gen_random_uuid(),
  lat numeric(5, 3) check (lat between -90 and 90),
  lon numeric(6, 3) check (lon between -180 and 180),
  expires_at timestamptz not null default clock_timestamp() + interval '5 minutes',
  check ((lat is null) = (lon is null)),
  check (expires_at <= clock_timestamp() + interval '5 minutes 5 seconds')
);

-- owner_id shares their data, member_id will see it, as in public.shares.
create table public.connect_requests (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  member_id uuid not null references auth.users (id) on delete cascade,
  role text not null check (role in ('viewer', 'editor')),
  scopes text[] not null check (scopes <@ array['diabetes', 'reminders', 'stock', 'lists', 'goals'] and cardinality(scopes) > 0),
  -- asked → accepted → done, or ended at any point (why is not kept, and never told).
  state text not null default 'asked' check (state in ('asked', 'accepted', 'done', 'ended')),
  code_hash text,
  tries int not null default 0,
  created_at timestamptz not null default clock_timestamp(),
  -- To answer, then to type the code.
  expires_at timestamptz not null default clock_timestamp() + interval '2 minutes',
  closed_at timestamptz,
  check (owner_id <> member_id)
);
create unique index connect_requests_one_per_owner on public.connect_requests (owner_id) where state in ('asked', 'accepted');
create unique index connect_requests_one_per_member on public.connect_requests (member_id) where state in ('asked', 'accepted');
create index connect_requests_owner_idx on public.connect_requests (owner_id, created_at);
create index connect_requests_member_idx on public.connect_requests (member_id, created_at);

-- Who can't reach me this way any more. The name as I saw it: theirs is no longer mine to read.
create table public.connect_blocks (
  id uuid not null unique default gen_random_uuid(),
  blocker_id uuid not null references auth.users (id) on delete cascade,
  blocked_id uuid not null references auth.users (id) on delete cascade,
  name text not null,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id)
);
create index connect_blocks_blocked_idx on public.connect_blocks (blocked_id);

-- For the limits: what kind of call, by whom, when. Never what was searched for.
create table public.connect_hits (
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('search', 'ask', 'tag_try', 'tag_set')),
  at timestamptz not null default clock_timestamp()
);
create index connect_hits_idx on public.connect_hits (user_id, kind, at);

alter table public.connect_tags enable row level security;
alter table public.connect_tags_freed enable row level security;
alter table public.connect_available enable row level security;
alter table public.connect_requests enable row level security;
alter table public.connect_blocks enable row level security;
alter table public.connect_hits enable row level security;
revoke all on public.connect_tags, public.connect_tags_freed, public.connect_available, public.connect_requests, public.connect_blocks, public.connect_hits from anon, authenticated;

create function public.connect_tag_freed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.connect_tags_freed as f (tag, user_id)
  -- Null when the account itself is being deleted.
  values (old.tag, (select u.id from auth.users u where u.id = old.user_id))
  on conflict (tag) do update set user_id = excluded.user_id, freed_at = excluded.freed_at;
  return null;
end;
$$;
create trigger connect_tag_changed after update of tag on public.connect_tags
for each row when (old.tag <> new.tag) execute function public.connect_tag_freed();
create trigger connect_tag_removed after delete on public.connect_tags
for each row execute function public.connect_tag_freed();

/* ---------- Helpers, for the functions below only ---------- */

-- The caller, one call at a time.
create function public.connect_me() returns uuid
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if me is null then
    raise exception 'not_signed_in' using errcode = '42501';
  end if;
  if me = any (public.hidden_accounts()) then
    raise exception 'dev_account' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('connect:' || me, 0));
  return me;
end;
$$;

-- May p_sender find and ask p_receiver at all? The one place to change for accounts that must never
-- be found this way.
create function public.connect_open_to(p_sender uuid, p_receiver uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_sender <> p_receiver
    and p_receiver <> all (public.hidden_accounts())
    and not exists (select 1 from public.connect_blocks where blocker_id = p_receiver and blocked_id = p_sender);
$$;

-- Counts one more call; false, and nothing counted, once there were p_max within p_window.
create function public.connect_hit(p_user uuid, p_kind text, p_max int, p_window interval) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.connect_hits where user_id = p_user and kind = p_kind and at > clock_timestamp() - p_window) >= p_max then
    return false;
  end if;
  insert into public.connect_hits (user_id, kind) values (p_user, p_kind);
  return true;
end;
$$;

-- What has served its purpose goes: at each step someone takes, and every minute (below).
create function public.connect_clean() returns void
language plpgsql security definer set search_path = '' as $$
begin
  -- Rows someone is using right now are left to the next time.
  delete from public.connect_available where user_id in (
    select user_id from public.connect_available where expires_at <= clock_timestamp() for update skip locked);
  update public.connect_requests set state = 'ended', closed_at = expires_at, code_hash = null where id in (
    select id from public.connect_requests where state in ('asked', 'accepted') and expires_at <= clock_timestamp() for update skip locked);
  delete from public.connect_requests where id in (
    select id from public.connect_requests where closed_at < clock_timestamp() - interval '10 minutes' for update skip locked);
  delete from public.connect_hits where at < clock_timestamp() - interval '30 days' or (kind <> 'tag_set' and at < clock_timestamp() - interval '1 day');
  delete from public.connect_tags_freed where freed_at < clock_timestamp() - interval '30 days';
end;
$$;

-- One request as p_me sees it. Why it ended is never said; who the other is, only once connected.
create function public.connect_request_view(r public.connect_requests, p_me uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', r.id,
    'name', (select p.name from public.profiles p where p.user_id = other.id),
    'role', r.role,
    'scopes', to_jsonb(r.scopes),
    'state', case when r.state in ('asked', 'accepted') and r.expires_at <= clock_timestamp() then 'ended' else r.state end,
    'left', case when r.state in ('asked', 'accepted') then greatest(0, ceil(extract(epoch from r.expires_at - clock_timestamp())))::int else 0 end,
    'person', case when r.state = 'done' then other.id end)
  from (select case when r.owner_id = p_me then r.member_id else r.owner_id end as id) other
  where r.id is not null;
$$;

-- Where p_me stands: what the page shows, whatever was missed meanwhile.
create function public.connect_view(p_me uuid) returns jsonb
language sql volatile security definer set search_path = '' as $$
  select jsonb_build_object(
    'tag', (select t.tag from public.connect_tags t where t.user_id = p_me),
    'available', (
      select jsonb_build_object('token', a.token, 'near', a.lat is not null, 'left', ceil(extract(epoch from a.expires_at - clock_timestamp()))::int)
      from public.connect_available a where a.user_id = p_me and a.expires_at > clock_timestamp()),
    -- Someone wants to share with me; and I asked someone. The one under way, or the last to finish, for a while.
    'incoming', (
      select public.connect_request_view(r, p_me) from public.connect_requests r
      where r.member_id = p_me and coalesce(r.closed_at, r.expires_at) > clock_timestamp() - interval '3 minutes'
      order by r.created_at desc limit 1),
    'outgoing', (
      select public.connect_request_view(r, p_me) from public.connect_requests r
      where r.owner_id = p_me and coalesce(r.closed_at, r.expires_at) > clock_timestamp() - interval '3 minutes'
      order by r.created_at desc limit 1));
$$;

revoke all on function public.connect_tag_freed(), public.connect_me(), public.connect_open_to(uuid, uuid), public.connect_hit(uuid, text, int, interval),
  public.connect_clean(), public.connect_request_view(public.connect_requests, uuid), public.connect_view(uuid) from public, anon, authenticated;

/* ---------- Both ---------- */

-- Asked every 2 seconds while the page waits for something: reads only.
create function public.connect_state() returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if me is null then
    raise exception 'not_signed_in' using errcode = '42501';
  end if;
  if me = any (public.hidden_accounts()) then
    raise exception 'dev_account' using errcode = '42501';
  end if;
  return public.connect_view(me);
end;
$$;

-- Refuse, or give up: either of the two, at any point before the share exists.
create function public.connect_end(p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := public.connect_me();
begin
  update public.connect_requests set state = 'ended', closed_at = clock_timestamp(), code_hash = null
  where id = p_id and me in (owner_id, member_id) and state in ('asked', 'accepted');
  return public.connect_view(me);
end;
$$;

-- My @tag; null gives it up. "taken" also stands for a reserved word and a tag still held.
create function public.connect_set_tag(p_tag text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := public.connect_me();
  t text := lower(btrim(p_tag));
  plain text;
begin
  perform public.connect_clean();
  if p_tag is null then
    delete from public.connect_tags where user_id = me;
    return public.connect_view(me);
  end if;
  if left(t, 1) = '@' then
    t := substr(t, 2);
  end if;
  if t !~ '^[a-z0-9_]{3,20}$' then
    return public.connect_view(me) || '{"error": "form"}';
  end if;
  if exists (select 1 from public.connect_tags where user_id = me and tag = t) then
    return public.connect_view(me);
  end if;
  if (select count(*) from public.connect_hits where user_id = me and kind = 'tag_set' and at > clock_timestamp() - interval '30 days') >= 4 then
    return public.connect_view(me) || '{"error": "changes"}';
  end if;
  if not public.connect_hit(me, 'tag_try', 10, interval '1 hour') then
    return public.connect_view(me) || '{"error": "rate"}';
  end if;
  plain := replace(t, '_', '');
  if plain ~ '^(remeed|admin|support|moderat|official|officiel)' or plain ~ 'remeed'
    or plain in ('', 'aide', 'help', 'contact', 'security', 'securite', 'system', 'systeme', 'service', 'root', 'staff', 'team', 'equipe', 'info',
      'sos', 'samu', 'urgence', 'urgences', 'emergency', 'police', 'pompiers', 'medecin', 'docteur', 'doctor', 'pharmacie', 'pharmacien', 'hopital',
      'infirmier', 'infirmiere', 'ameli', 'cpam', 'null', 'undefined', 'anonymous', 'anonyme', 'everyone', 'tous') then
    return public.connect_view(me) || '{"error": "taken"}';
  end if;
  begin
    insert into public.connect_tags as c (user_id, tag) values (me, t)
    on conflict (user_id) do update set tag = excluded.tag, since = now();
    -- Looked at once the tag is ours, so that one given up at this very moment counts too.
    if exists (select 1 from public.connect_tags_freed where tag = t and user_id is distinct from me and freed_at > clock_timestamp() - interval '30 days') then
      raise unique_violation;
    end if;
    delete from public.connect_tags_freed where tag = t;
  exception when unique_violation then
    return public.connect_view(me) || '{"error": "taken"}';
  end;
  perform public.connect_hit(me, 'tag_set', 4, interval '30 days');
  return public.connect_view(me);
end;
$$;

/* ---------- The receiver ---------- */

-- Findable for 5 minutes. Called again with a position while it runs: nearby too, without more time.
create function public.connect_start(p_lat numeric default null, p_lon numeric default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := public.connect_me();
begin
  perform public.connect_clean();
  if not exists (select 1 from public.profiles where user_id = me) then
    return public.connect_view(me) || '{"error": "name"}';
  end if;
  if (p_lat is null) <> (p_lon is null) or abs(p_lat) > 90 or abs(p_lon) > 180 then
    return public.connect_view(me) || '{"error": "form"}';
  end if;
  delete from public.connect_available where user_id = me and expires_at <= clock_timestamp();
  if exists (select 1 from public.connect_requests where me in (owner_id, member_id) and state in ('asked', 'accepted') and expires_at > clock_timestamp()) then
    return public.connect_view(me) || '{"error": "open"}';
  end if;
  insert into public.connect_available as a (user_id, lat, lon) values (me, p_lat, p_lon)
  on conflict (user_id) do update set lat = coalesce(excluded.lat, a.lat), lon = coalesce(excluded.lon, a.lon);
  return public.connect_view(me);
end;
$$;

create function public.connect_stop() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := public.connect_me();
begin
  delete from public.connect_available where user_id = me;
  return public.connect_view(me);
end;
$$;

-- Yes: the code to read out, answered once and kept hashed. Asked again (the page was reloaded), a new
-- one replaces it, with the same time and the same tries left.
create function public.connect_accept(p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := public.connect_me();
  -- 32 random bits from the server's strong source.
  v_code text := lpad(((('x' || left(gen_random_uuid()::text, 8))::bit(32)::bigint) % 1000000)::text, 6, '0');
begin
  update public.connect_requests set
    state = 'accepted',
    code_hash = encode(sha256(convert_to(id || ':' || v_code, 'UTF8')), 'hex'),
    expires_at = case state when 'asked' then clock_timestamp() + interval '2 minutes' else expires_at end
  where id = p_id and member_id = me and state in ('asked', 'accepted') and expires_at > clock_timestamp();
  if not found then
    return public.connect_view(me) || '{"error": "gone"}';
  end if;
  return public.connect_view(me) || jsonb_build_object('code', v_code);
end;
$$;

-- No, and never again from this person, who is told no more than for a no.
create function public.connect_block(p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := public.connect_me();
  v_owner uuid;
begin
  update public.connect_requests set
    state = case when state in ('asked', 'accepted') then 'ended' else state end,
    closed_at = coalesce(closed_at, clock_timestamp()),
    code_hash = null
  where id = p_id and member_id = me and state <> 'done'
  returning owner_id into v_owner;
  if v_owner is null then
    return public.connect_view(me) || '{"error": "gone"}';
  end if;
  insert into public.connect_blocks (blocker_id, blocked_id, name)
  values (me, v_owner, coalesce((select p.name from public.profiles p where p.user_id = v_owner), '?'))
  on conflict do nothing;
  return public.connect_view(me);
end;
$$;

create function public.connect_blocked() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', b.id, 'name', b.name, 'at', b.created_at) order by b.created_at desc), '[]')
  from public.connect_blocks b where b.blocker_id = auth.uid();
$$;

create function public.connect_unblock(p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := public.connect_me();
begin
  delete from public.connect_blocks where id = p_id and blocker_id = me;
  return public.connect_blocked();
end;
$$;

/* ---------- The sender ---------- */

-- By @tag, by the token of a QR code, or around a position, which is used here and not kept. Only
-- people available now. Unknown tag, someone not available, someone who blocked me, a dev account:
-- one query and the same empty answer. Never a tag, an account id, a position or a distance.
create function public.connect_find(p_tag text default null, p_token uuid default null, p_lat numeric default null, p_lon numeric default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := public.connect_me();
  t text := lower(btrim(p_tag));
  v_lat double precision := round(p_lat, 3);
  v_lon double precision := round(p_lon, 3);
  found_people jsonb;
begin
  perform public.connect_clean();
  if num_nonnulls(p_tag, p_token, p_lat) <> 1 or (p_lat is null) <> (p_lon is null) then
    return '{"people": [], "error": "form"}';
  end if;
  if not public.connect_hit(me, 'search', 20, interval '10 minutes') then
    return '{"people": [], "error": "rate"}';
  end if;
  if left(t, 1) = '@' then
    t := substr(t, 2);
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('token', q.token, 'name', q.name, 'already', q.already) order by q.name, q.token), '[]') into found_people
  from (
    select a.token, p.name,
      exists (select 1 from public.shares s where s.owner_id = me and s.member_id = a.user_id) as already
    from public.connect_available a
    join public.profiles p on p.user_id = a.user_id
    left join public.connect_tags g on g.user_id = a.user_id
    where a.expires_at > clock_timestamp()
      and public.connect_open_to(me, a.user_id)
      and (a.token = p_token
        or g.tag = t
        -- Both positions are rounded: 300 m finds the person in the same room.
        or 111.32 * sqrt(power(a.lat::float8 - v_lat, 2) + power((a.lon::float8 - v_lon) * cos(radians(v_lat)), 2)) <= 0.3)
    order by p.name, a.token
    limit 10) q;
  return jsonb_build_object('people', found_people);
end;
$$;

-- "I would like to share this with you." Ends the other's availability, position included, and mine.
create function public.connect_ask(p_token uuid, p_role text, p_scopes text[]) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := public.connect_me();
  target uuid;
begin
  perform public.connect_clean();
  if p_role is null or p_role not in ('viewer', 'editor') or p_scopes is null or cardinality(p_scopes) = 0
    or array_position(p_scopes, null) is not null
    or not p_scopes <@ array['diabetes', 'reminders', 'stock', 'lists', 'goals'] then
    return public.connect_view(me) || '{"error": "form"}';
  end if;
  begin
    perform public.storage_check(me);
  exception when raise_exception then
    return public.connect_view(me) || '{"error": "consent"}';
  end;
  if not exists (select 1 from public.profiles where user_id = me) then
    return public.connect_view(me) || '{"error": "name"}';
  end if;
  if exists (select 1 from public.connect_requests where me in (owner_id, member_id) and state in ('asked', 'accepted') and expires_at > clock_timestamp()) then
    return public.connect_view(me) || '{"error": "open"}';
  end if;
  if not public.connect_hit(me, 'ask', 10, interval '1 hour') then
    return public.connect_view(me) || '{"error": "rate"}';
  end if;
  -- Both rows, always in the same order: two people asking each other at once don't block one another,
  -- and of two senders the second finds the row gone.
  perform 1 from public.connect_available where user_id = me or token = p_token order by user_id for update;
  select a.user_id into target from public.connect_available a
  where a.token = p_token and a.expires_at > clock_timestamp() and public.connect_open_to(me, a.user_id);
  if target is null then
    return public.connect_view(me) || '{"error": "gone"}';
  end if;
  if exists (select 1 from public.shares where owner_id = me and member_id = target) then
    return public.connect_view(me) || '{"error": "already"}';
  end if;
  if not public.circle_room(me) then
    return public.connect_view(me) || '{"error": "full"}';
  end if;
  begin
    -- Someone may have asked me while I waited for the rows.
    if exists (select 1 from public.connect_requests where me in (owner_id, member_id) and state in ('asked', 'accepted') and expires_at > clock_timestamp()) then
      raise unique_violation;
    end if;
    delete from public.connect_available where user_id in (me, target);
    insert into public.connect_requests (owner_id, member_id, role, scopes) values (me, target, p_role, array(select distinct s from unnest(p_scopes) s order by s));
  exception when unique_violation then
    return public.connect_view(me) || '{"error": "open"}';
  end;
  return public.connect_view(me);
end;
$$;

-- The code read out by the other: right, the share is made; wrong, one try less, and no hint.
create function public.connect_confirm(p_id uuid, p_code text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := public.connect_me();
  r public.connect_requests;
  refused text;
begin
  -- Before the request's own row: a withdrawal of consent takes them in this order.
  begin
    perform public.storage_check(me);
  exception when raise_exception then
    return public.connect_view(me) || '{"error": "consent"}';
  end;
  select * into r from public.connect_requests where id = p_id and owner_id = me for update;
  if r.id is null or r.state <> 'accepted' or r.expires_at <= clock_timestamp() or r.tries >= 5 then
    return public.connect_view(me) || '{"error": "gone"}';
  end if;
  if r.code_hash is distinct from encode(sha256(convert_to(r.id || ':' || coalesce(p_code, ''), 'UTF8')), 'hex') then
    update public.connect_requests set
      tries = tries + 1,
      state = case when tries + 1 >= 5 then 'ended' else state end,
      closed_at = case when tries + 1 >= 5 then clock_timestamp() end,
      code_hash = case when tries + 1 >= 5 then null else code_hash end
    where id = r.id;
    return public.connect_view(me) || jsonb_build_object('error', 'wrong', 'tries', 4 - r.tries);
  end if;
  begin
    -- As in claim_invite. In the circle already since the request: left as it is.
    insert into public.shares (owner_id, member_id, role, scopes) values (r.owner_id, r.member_id, r.role, r.scopes)
    on conflict (owner_id, member_id) do nothing;
  exception
    when raise_exception then
      if sqlerrm <> 'circle_full' then raise; end if;
      refused := 'full';
    when insufficient_privilege then
      refused := 'gone';
  end;
  update public.connect_requests set state = case when refused is null then 'done' else 'ended' end, closed_at = clock_timestamp(), code_hash = null
  where id = r.id;
  return public.connect_view(me) || case when refused is null then '{}'::jsonb else jsonb_build_object('error', refused) end;
end;
$$;

revoke all on function public.connect_state(), public.connect_end(uuid), public.connect_set_tag(text), public.connect_start(numeric, numeric), public.connect_stop(),
  public.connect_accept(uuid), public.connect_block(uuid), public.connect_blocked(), public.connect_unblock(uuid),
  public.connect_find(text, uuid, numeric, numeric), public.connect_ask(uuid, text, text[]), public.connect_confirm(uuid, text) from public, anon;
grant execute on function public.connect_state(), public.connect_end(uuid), public.connect_set_tag(text), public.connect_start(numeric, numeric), public.connect_stop(),
  public.connect_accept(uuid), public.connect_block(uuid), public.connect_blocked(), public.connect_unblock(uuid),
  public.connect_find(text, uuid, numeric, numeric), public.connect_ask(uuid, text, text[]), public.connect_confirm(uuid, text) to authenticated;

/* ---------- Consent and export ---------- */

-- "Ne plus stocker en ligne": what I was about to share goes with the rest. My tag, my blocks and my
-- being available say nothing of my health and stay mine, like my name.
create function public.connect_after_no() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.connect_requests where owner_id = new.user_id;
  return null;
end;
$$;
revoke all on function public.connect_after_no() from public, anon, authenticated;
create trigger connect_after_no after insert on public.consents
for each row when (not new.given) execute function public.connect_after_no();

-- As in 20261230000000_consent.sql, plus 'connect'. No position: it is gone within minutes, and
-- 'available' only says until when.
create or replace function public.export_stored() returns jsonb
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
    'payments', (select coalesce(jsonb_agg(jsonb_build_object('amount', p.amount, 'currency', p.currency, 'created_at', p.created_at, 'refunded_at', p.refunded_at) order by p.created_at), '[]') from public.payments p where p.user_id = me.id),
    'connect', jsonb_build_object(
      'tag', (select to_jsonb(t) - 'user_id' from public.connect_tags t where t.user_id = me.id),
      'tags_given_up', (select coalesce(jsonb_agg(to_jsonb(f) - 'user_id' order by f.freed_at), '[]') from public.connect_tags_freed f where f.user_id = me.id),
      'available_until', (select a.expires_at from public.connect_available a where a.user_id = me.id),
      'requests', (select coalesce(jsonb_agg(jsonb_build_object('mine', r.owner_id = me.id, 'role', r.role, 'scopes', r.scopes, 'state', r.state, 'created_at', r.created_at) order by r.created_at), '[]') from public.connect_requests r where me.id in (r.owner_id, r.member_id)),
      'blocked', (select coalesce(jsonb_agg(jsonb_build_object('name', b.name, 'created_at', b.created_at) order by b.created_at), '[]') from public.connect_blocks b where b.blocker_id = me.id),
      'calls', (select coalesce(jsonb_agg(jsonb_build_object('kind', h.kind, 'at', h.at) order by h.at), '[]') from public.connect_hits h where h.user_id = me.id)))
  from (select auth.uid() as id) me
  where me.id is not null;
$$;

/* ---------- Every minute ---------- */

-- A position goes within the minute that follows the 5 minutes, even if nobody opens the page again.
select cron.schedule('remeed-connect', '* * * * *', $$select public.connect_clean()$$);
