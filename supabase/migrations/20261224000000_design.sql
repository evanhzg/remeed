-- "remeed design", the paid plan: a year at a time, never renewed by itself.
-- It opens looks, a freely laid out Today page and more than one person in the
-- circle. Nothing about health, safety or export depends on it.
-- Dormant until app_config.design.selling is true: before that nobody can pay and
-- the circle has no limit.

create table public.app_config (
  key text primary key,
  value jsonb not null
);
alter table public.app_config enable row level security;
revoke all on public.app_config from anon, authenticated;
insert into public.app_config (key, value) values ('design', '{"selling": false}');

create table public.plans (
  user_id uuid primary key references auth.users (id) on delete cascade,
  -- Null: no end (a gift).
  until timestamptz,
  source text not null check (source in ('gift', 'paid')),
  updated_at timestamptz not null default now()
);
alter table public.plans enable row level security;
revoke all on public.plans from anon, authenticated;

-- One row per payment, so that one can't count twice and a refund finds its year.
-- No card, name or email: those stay with the payment provider.
create table public.payments (
  session text primary key,
  intent text unique,
  user_id uuid references auth.users (id) on delete set null,
  amount integer not null,
  currency text not null,
  created_at timestamptz not null default now(),
  refunded_at timestamptz
);
create index payments_user_idx on public.payments (user_id);
alter table public.payments enable row level security;
revoke all on public.payments from anon, authenticated;

create function public.design_selling() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select (value ->> 'selling')::boolean from public.app_config where key = 'design'), false);
$$;
revoke all on function public.design_selling() from public, anon, authenticated;
grant execute on function public.design_selling() to service_role;

create function public.has_design(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.plans where user_id = p_user and (until is null or until > now()));
$$;
revoke all on function public.has_design(uuid) from public, anon, authenticated;
grant execute on function public.has_design(uuid) to service_role;

-- What the app asks: my plan, and whether it is on sale.
create function public.design_state() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'active', public.has_design(auth.uid()),
    'until', (select until from public.plans where user_id = auth.uid()),
    'selling', public.design_selling());
$$;
revoke all on function public.design_state() from public, anon;
grant execute on function public.design_state() to authenticated;

/* ---------- Payments (the design function, service role only) ---------- */

-- A paid session adds a year, once. True when it did.
create function public.design_paid(p_session text, p_intent text, p_user uuid, p_amount integer, p_currency text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare known boolean := exists (select 1 from auth.users where id = p_user);
begin
  insert into public.payments (session, intent, user_id, amount, currency)
  values (p_session, p_intent, case when known then p_user end, p_amount, p_currency)
  on conflict do nothing;
  if not found or not known then
    return false;
  end if;
  insert into public.plans as p (user_id, until, source) values (p_user, now() + interval '1 year', 'paid')
  on conflict (user_id) do update set
    until = case when p.until is null then null else greatest(p.until, now()) + interval '1 year' end,
    source = case when p.until is null then p.source else 'paid' end,
    updated_at = now();
  return true;
end;
$$;
revoke all on function public.design_paid(text, text, uuid, integer, text) from public, anon, authenticated;
grant execute on function public.design_paid(text, text, uuid, integer, text) to service_role;

-- A full refund takes its year back, once.
create function public.design_refunded(p_intent text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare u uuid;
begin
  update public.payments set refunded_at = now() where intent = p_intent and refunded_at is null returning user_id into u;
  if not found then
    return false;
  end if;
  update public.plans set until = until - interval '1 year', updated_at = now() where user_id = u;
  return true;
end;
$$;
revoke all on function public.design_refunded(text) from public, anon, authenticated;
grant execute on function public.design_refunded(text) to service_role;

/* ---------- The circle: one person, more with the plan ---------- */

-- Room for one more? Always, until the plan is on sale.
create function public.circle_room(p_owner uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select not public.design_selling() or public.has_design(p_owner)
    or not exists (select 1 from public.shares where owner_id = p_owner);
$$;
revoke all on function public.circle_room(uuid) from public, anon, authenticated;
grant execute on function public.circle_room(uuid) to service_role;

-- Only a new person is ever refused: those already in a circle stay, whatever happens to the plan.
create function public.shares_before_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('circle:' || new.owner_id, 0));
  if not exists (select 1 from public.shares where owner_id = new.owner_id and member_id = new.member_id)
    and not public.circle_room(new.owner_id) then
    raise exception 'circle_full' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
revoke all on function public.shares_before_insert() from public, anon, authenticated;
create trigger shares_before_insert before insert on public.shares for each row execute function public.shares_before_insert();
