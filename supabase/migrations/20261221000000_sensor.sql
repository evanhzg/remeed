-- Dexcom and FreeStyle Libre accounts (unofficial follower services), one per
-- person, read every 5 minutes by the sensor function. Only that function
-- (service role) reads or writes these tables: what it holds never reaches a
-- device. `secret` is encrypted by the function (AES-GCM, key in its own
-- environment), so a copy of the database is not enough to open it.

create table public.sensor_links (
  user_id uuid primary key references auth.users (id) on delete cascade,
  -- New at each sign-in: a read that was under way for the previous one writes nothing.
  link_id uuid not null,
  provider text not null check (provider in ('dexcom', 'libre')),
  status text not null default 'connected' check (status in ('connected', 'error')),
  region text not null,
  -- Encrypted JSON. Dexcom: account id, password, session. Libre: access token only, never the password.
  secret text,
  last_error text,
  last_fetch_at timestamptz,
  last_reading_at timestamptz,
  -- No read before then, after the maker said "too many requests".
  wait_until timestamptz,
  updated_at timestamptz not null default now()
);
alter table public.sensor_links enable row level security;
revoke all on public.sensor_links from anon, authenticated;

-- Sign-in attempts: five per quarter of an hour, so that this can't be used to
-- guess passwords, and a person doesn't lock their own account.
create table public.sensor_tries (
  user_id uuid primary key references auth.users (id) on delete cascade,
  since timestamptz not null default now(),
  count int not null default 1
);
alter table public.sensor_tries enable row level security;
revoke all on public.sensor_tries from anon, authenticated;

create function public.sensor_try(p_user uuid) returns boolean
language sql security definer set search_path = '' as $$
  insert into public.sensor_tries as s (user_id) values (p_user)
  on conflict (user_id) do update set
    since = case when s.since < now() - interval '15 minutes' then now() else s.since end,
    count = case when s.since < now() - interval '15 minutes' then 1 else s.count + 1 end
  returning count <= 5;
$$;
revoke all on function public.sensor_try(uuid) from public, anon, authenticated;
grant execute on function public.sensor_try(uuid) to service_role;

select cron.schedule(
  'remeed-sensor',
  '*/5 * * * *',
  $$
  select net.http_post(
    url := 'https://<project-ref>.supabase.co/functions/v1/sensor',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'push_cron_secret')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 30000
  );
  $$
);
