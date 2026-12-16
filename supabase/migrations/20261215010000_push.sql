-- Web Push: each installed app's subscription, and a log so a notification goes out once.

create table public.push_subscriptions (
  endpoint text primary key check (endpoint like 'https://%' and char_length(endpoint) < 1000),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  p256dh text not null check (char_length(p256dh) < 200),
  auth text not null check (char_length(auth) < 100),
  -- The phone's time zone and language, so reminders ring at local time in its words.
  tz text not null default 'Europe/Paris' check (char_length(tz) < 64),
  lang text not null default 'fr' check (lang in ('fr', 'en')),
  created_at timestamptz not null default now()
);
create index push_subscriptions_user_idx on public.push_subscriptions (user_id);

alter table public.push_subscriptions enable row level security;
create policy "push: read own" on public.push_subscriptions
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "push: add own" on public.push_subscriptions
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "push: update own" on public.push_subscriptions
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "push: remove own" on public.push_subscriptions
  for delete to authenticated using ((select auth.uid()) = user_id);
revoke all on public.push_subscriptions from anon, authenticated;
grant select, insert, update, delete on public.push_subscriptions to authenticated;

-- Written only by the push function (service role): no client access at all.
create table public.push_log (
  user_id uuid not null references auth.users (id) on delete cascade,
  key text not null,
  sent_at timestamptz not null default now(),
  primary key (user_id, key)
);
alter table public.push_log enable row level security;
revoke all on public.push_log from anon, authenticated;

create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;
