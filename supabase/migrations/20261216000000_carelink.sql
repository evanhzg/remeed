-- CareLink (Medtronic) link: OAuth tokens and polling state per account.
-- Only the carelink function (service role) reads or writes it: tokens never
-- reach a device. What a device needs (status, pump info) is written as a
-- synced record (store 'settings', id 'carelink'), readings as 'entry' records.

create table public.carelink_links (
  user_id uuid primary key references auth.users (id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'connected', 'error')),
  -- One-time login (PKCE), cleared once tokens are obtained.
  state text,
  verifier text,
  -- OAuth client and endpoints, from Medtronic's discovery document.
  token_url text,
  client_id text,
  audience text,
  scope text,
  redirect_uri text,
  cumulus_url text,
  carelink_url text,
  access_token text,
  refresh_token text,
  access_expires_at timestamptz,
  username text,
  role text,
  tz text not null default 'Europe/Paris',
  last_error text,
  last_fetch_at timestamptz,
  last_reading_at timestamptz,
  -- The last answer, to adapt the parser to what CareLink really sends.
  last_payload jsonb,
  updated_at timestamptz not null default now()
);

alter table public.carelink_links enable row level security;
revoke all on public.carelink_links from anon, authenticated;

-- CGM readings from CareLink: one record per 5-minute slot in store 'cgm',
-- written only by the carelink function. Phones pull the recent ones.
alter table public.records drop constraint records_store_check;
alter table public.records add constraint records_store_check
  check (store in ('entry', 'item', 'move', 'reminder', 'food', 'meal', 'settings', 'cgm'));
create index records_cgm_at on public.records (user_id, ((data->>'at'))) where store = 'cgm';

select cron.schedule(
  'remeed-carelink',
  '*/5 * * * *',
  $$
  select net.http_post(
    url := 'https://<project-ref>.supabase.co/functions/v1/carelink',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'push_cron_secret')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 30000
  );
  $$
);
