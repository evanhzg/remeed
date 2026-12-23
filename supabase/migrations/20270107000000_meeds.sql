-- Meeds belong to the account, and go with "remeed design". Until now each device worked them out from
-- its own copy (records settings/meeds): here the server keeps what each day brought, what was given
-- and what was opened, does the sum, and takes the payment, so two devices can't spend the same meeds.
--
-- What it can't know is whether a thing was really done: the device says how many, within what a day
-- may bring. Nothing but numbers is kept: no name of a reminder, a goal or a check-in.
-- Safe with the app that was live before it, which goes on with its records. Checked by supabase/tests/meeds.sql.

/* ---------- What is kept ---------- */

-- The meeds of the records were taken in, once. Goes with them when nothing may be stored any more.
create table public.meeds_accounts (
  user_id uuid primary key references auth.users (id) on delete cascade,
  taken_in_at timestamptz not null default now()
);
-- How many of each a day had, within the limits of lib/meeds.ts (KINDS).
create table public.meeds_days (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  reminders smallint not null default 0 check (reminders between 0 and 5),
  steps smallint not null default 0 check (steps between 0 and 5),
  checkins smallint not null default 0 check (checkins between 0 and 3),
  closed smallint not null default 0 check (closed between 0 and 1),
  primary key (user_id, day)
);
-- Pieces opened for good (lib/pieces.ts).
create table public.meeds_opened (
  user_id uuid not null references auth.users (id) on delete cascade,
  piece text not null check (piece ~ '^[a-z0-9-]{1,40}$'),
  cost int not null check (cost between 0 and 1000),
  at timestamptz not null default now(),
  primary key (user_id, piece)
);
-- Given (above zero), or spent before on a colour set of 30 days ('look:…', below zero).
create table public.meeds_extra (
  user_id uuid not null references auth.users (id) on delete cascade,
  id text not null check (char_length(id) between 1 and 80),
  n int not null check (n between -100000 and 100000),
  at timestamptz not null default now(),
  primary key (user_id, id)
);
-- Read and written by the functions below only.
alter table public.meeds_accounts enable row level security;
alter table public.meeds_days enable row level security;
alter table public.meeds_opened enable row level security;
alter table public.meeds_extra enable row level security;
revoke all on public.meeds_accounts, public.meeds_days, public.meeds_opened, public.meeds_extra from anon, authenticated;

-- What days brought comes from what was noted: only with the same agreement as the rest.
create trigger meeds_days_need_consent before insert or update on public.meeds_days
for each row execute function public.need_consent('user_id');

/* ---------- The sum ---------- */

-- As PIECE_COST and PIECES in lib/pieces.ts (lib/meeds.test.ts compares them). Null: no such piece.
create function public.meeds_cost(p_piece text) returns int
language sql immutable set search_path = '' as $$
  select case
    when p_piece in ('trefle', 'coeur', 'soleil', 'eclat') then 30
    when p_piece in ('constellation', 'ecailles', 'confettis', 'carnet') then 60
    when p_piece in ('aurore', 'crepuscule', 'large') then 90
  end;
$$;

create function public.meeds_balance(p_user uuid) returns int
language sql stable security definer set search_path = '' as $$
  select greatest(0,
    coalesce((select sum(reminders + steps + checkins + 3 * closed) from public.meeds_days where user_id = p_user), 0)
    + coalesce((select sum(n) from public.meeds_extra where user_id = p_user), 0)
    - coalesce((select sum(cost) from public.meeds_opened where user_id = p_user), 0))::int;
$$;

-- What the app shows. `stored` false: the person keeps what they note on their device, so the days are
-- counted there; what was given and opened still belongs to the account.
create function public.meeds_state(p_user uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'plan', true,
    'stored', s.yes,
    'balance', case when s.yes then public.meeds_balance(p_user) end,
    'days', case when s.yes then coalesce((select jsonb_object_agg(to_char(d.day, 'YYYY-MM-DD'), concat(d.reminders, d.steps, d.checkins, d.closed)) from public.meeds_days d where d.user_id = p_user), '{}') else '{}' end,
    'extra', coalesce((select sum(e.n) from public.meeds_extra e where e.user_id = p_user and (s.yes or e.id not like 'look:%')), 0),
    'opened', coalesce((select jsonb_agg(jsonb_build_object('id', o.piece, 'at', o.at, 'cost', o.cost) order by o.at, o.piece) from public.meeds_opened o where o.user_id = p_user), '[]'))
  from (select public.storage_allowed(p_user) as yes) s;
$$;

/* ---------- Taking in what the devices had ---------- */

-- A day, or null when it isn't one.
create function public.meeds_day(p text) returns date
language plpgsql immutable set search_path = '' as $$
begin
  if p !~ '^\d{4}-\d{2}-\d{2}$' then return null; end if;
  return p::date;
exception when others then
  return null;
end;
$$;
create function public.meeds_time(p text) returns timestamptz
language plpgsql stable set search_path = '' as $$
begin
  return p::timestamptz;
exception when others then
  return null;
end;
$$;

-- The records settings/meeds and settings/meeds-pieces, once per account. Nothing earned or opened is lost.
create function public.meeds_take_in(p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  m jsonb;
  p jsonb;
begin
  insert into public.meeds_accounts (user_id) values (p_user) on conflict do nothing;
  if not found then return; end if;
  select data into m from public.records where user_id = p_user and store = 'settings' and id = 'meeds' and not deleted;
  select data into p from public.records where user_id = p_user and store = 'settings' and id = 'meeds-pieces' and not deleted;

  insert into public.meeds_days as d (user_id, day, reminders, steps, checkins, closed)
  select p_user, x.day, least(5, max(x.r)), least(5, max(x.s)), least(3, max(x.c)), least(1, max(x.d))
  from (
    -- One key per thing done: 'r:<id>:<day>', 's:<id>', 'c:<id>', 'd:<day>'.
    select public.meeds_day(k.value) as day,
      count(*) filter (where k.key like 'r:%') as r, count(*) filter (where k.key like 's:%') as s,
      count(*) filter (where k.key like 'c:%') as c, count(*) filter (where k.key like 'd:%') as d
    from jsonb_each_text(case when jsonb_typeof(m -> 'kept') = 'object' then m -> 'kept' else '{}' end) k
    group by 1
    union all
    -- Closed days, month by month: four digits a day, from the 1st on.
    select f.first + i, substr(f.digits, i * 4 + 1, 1)::int, substr(f.digits, i * 4 + 2, 1)::int, substr(f.digits, i * 4 + 3, 1)::int, substr(f.digits, i * 4 + 4, 1)::int
    from (
      select public.meeds_day(k.key || '-01') as first, k.value as digits
      from jsonb_each_text(case when jsonb_typeof(m -> 'folded' -> 'days') = 'object' then m -> 'folded' -> 'days' else '{}' end) k
      where k.value ~ '^(\d{4}){1,31}$'
    ) f, generate_series(0, length(f.digits) / 4 - 1) i
    where date_trunc('month', (f.first + i)::timestamp) = f.first::timestamp
  ) x
  where x.day between '2024-01-01' and current_date + 1 and x.r + x.s + x.c + x.d > 0
  group by x.day
  on conflict (user_id, day) do update set
    reminders = greatest(d.reminders, excluded.reminders), steps = greatest(d.steps, excluded.steps),
    checkins = greatest(d.checkins, excluded.checkins), closed = greatest(d.closed, excluded.closed);

  insert into public.meeds_extra (user_id, id, n, at)
  select p_user, left('look:' || (s ->> 'at'), 80), -least(1000, (s ->> 'cost')::numeric)::int, coalesce(public.meeds_time(s ->> 'at'), now())
  from jsonb_array_elements(case when jsonb_typeof(m -> 'spent') = 'array' then m -> 'spent' else '[]' end) s
  where jsonb_typeof(s -> 'cost') = 'number' and (s ->> 'cost')::numeric > 0 and s ->> 'at' is not null
  on conflict do nothing;

  insert into public.meeds_opened (user_id, piece, cost, at)
  select p_user, o ->> 'id', least(1000, greatest(0, (o ->> 'cost')::numeric))::int, coalesce(public.meeds_time(o ->> 'at'), now())
  from jsonb_array_elements(case when jsonb_typeof(p -> 'list') = 'array' then p -> 'list' else '[]' end) o
  where o ->> 'id' ~ '^[a-z0-9-]{1,40}$' and jsonb_typeof(o -> 'cost') = 'number'
  on conflict do nothing;
end;
$$;
revoke all on function public.meeds_cost(text), public.meeds_balance(uuid), public.meeds_state(uuid), public.meeds_day(text), public.meeds_time(text), public.meeds_take_in(uuid) from public, anon, authenticated;

/* ---------- What the app calls ---------- */

-- p_days: 'YYYY-MM-DD' → four digits (reminders, steps, check-ins, day closed), only those the server
-- doesn't have yet. A day only ever goes up, and one of long ago is refused. Answers with everything.
create function public.meeds_sync(p_days jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if me is null then
    raise exception 'not_signed_in' using errcode = '42501';
  end if;
  if not public.has_design(me) then
    return jsonb_build_object('plan', false);
  end if;
  if public.storage_allowed(me) then
    perform pg_advisory_xact_lock(hashtextextended('meeds:' || me, 0));
    perform public.meeds_take_in(me);
    if jsonb_typeof(p_days) = 'object' and pg_column_size(p_days) < 16384 then
      insert into public.meeds_days as d (user_id, day, reminders, steps, checkins, closed)
      select me, x.day, least(5, substr(x.n, 1, 1)::int), least(5, substr(x.n, 2, 1)::int), least(3, substr(x.n, 3, 1)::int), least(1, substr(x.n, 4, 1)::int)
      from (select public.meeds_day(k.key) as day, k.value as n from jsonb_each_text(p_days) k where k.value ~ '^\d{4}$') x
      where x.day between current_date - 400 and current_date + 1
      on conflict (user_id, day) do update set
        reminders = greatest(d.reminders, excluded.reminders), steps = greatest(d.steps, excluded.steps),
        checkins = greatest(d.checkins, excluded.checkins), closed = greatest(d.closed, excluded.closed);
    end if;
  end if;
  return public.meeds_state(me);
end;
$$;

-- Opens a piece for good, once, if the account can pay for it. Someone who keeps what they note on their
-- device has no days here: the device did the sum, and only the piece is written, which says nothing of health.
create function public.meeds_open(p_piece text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  price int := public.meeds_cost(p_piece);
  stored boolean;
begin
  if me is null then
    raise exception 'not_signed_in' using errcode = '42501';
  end if;
  if not public.has_design(me) then
    raise exception 'no_plan' using errcode = 'P0001';
  end if;
  if price is null then
    raise exception 'no_piece' using errcode = 'P0001';
  end if;
  -- One at a time: the second of two devices sees what the first one spent.
  perform pg_advisory_xact_lock(hashtextextended('meeds:' || me, 0));
  stored := public.storage_allowed(me);
  if stored then
    perform public.meeds_take_in(me);
  end if;
  if not exists (select 1 from public.meeds_opened where user_id = me and piece = p_piece) then
    if stored and public.meeds_balance(me) < price then
      raise exception 'not_enough' using errcode = 'P0001';
    end if;
    insert into public.meeds_opened (user_id, piece, cost) values (me, p_piece, price);
  end if;
  return public.meeds_state(me);
end;
$$;
revoke all on function public.meeds_sync(jsonb), public.meeds_open(text) from public, anon;
grant execute on function public.meeds_sync(jsonb), public.meeds_open(text) to authenticated;

-- By hand, from the SQL editor: select public.meeds_give('someone@example.com', 100);
-- Below zero takes some back. Answers how many were given in all.
create function public.meeds_give(p_email text, p_n int) returns int
language plpgsql security definer set search_path = '' as $$
declare u uuid;
begin
  select id into u from auth.users where lower(email) = lower(trim(p_email));
  if u is null then
    raise exception 'no account with this e-mail';
  end if;
  insert into public.meeds_extra (user_id, id, n) values (u, 'gift:' || gen_random_uuid(), p_n);
  return (select sum(n) from public.meeds_extra where user_id = u and id like 'gift:%');
end;
$$;
revoke all on function public.meeds_give(text, int) from public, anon, authenticated;

/* ---------- Consent, and the copy of what is online ---------- */

-- "Ne plus stocker en ligne": the days go with the records. What was given and opened stays, as the plan does.
create function public.meeds_after_no() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.kind = 'health_storage' and not new.given then
    delete from public.meeds_days where user_id = new.user_id;
    delete from public.meeds_accounts where user_id = new.user_id;
  end if;
  return null;
end;
$$;
revoke all on function public.meeds_after_no() from public, anon, authenticated;
create trigger meeds_after_no after insert on public.consents
for each row execute function public.meeds_after_no();

-- Wrapped, so that whatever the version before it exports stays.
alter function public.export_stored() rename to export_stored_before_meeds;
revoke all on function public.export_stored_before_meeds() from public, anon, authenticated;
create function public.export_stored() returns jsonb
language sql stable security definer set search_path = '' as $$
  select public.export_stored_before_meeds() || jsonb_build_object('meeds', jsonb_build_object(
    'days', (select coalesce(jsonb_agg(to_jsonb(d) - 'user_id' order by d.day), '[]') from public.meeds_days d where d.user_id = me.id),
    'opened', (select coalesce(jsonb_agg(to_jsonb(o) - 'user_id' order by o.at), '[]') from public.meeds_opened o where o.user_id = me.id),
    'extra', (select coalesce(jsonb_agg(to_jsonb(e) - 'user_id' order by e.at), '[]') from public.meeds_extra e where e.user_id = me.id)))
  from (select auth.uid() as id) me
  where me.id is not null;
$$;
revoke all on function public.export_stored() from public, anon;
grant execute on function public.export_stored() to authenticated;
