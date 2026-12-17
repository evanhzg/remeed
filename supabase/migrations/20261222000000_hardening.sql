-- From the security review of 17 December 2026 (docs/SECURITY.md).
-- Run after deploying the carelink function of the same change: the older one
-- still writes last_payload.

-- Medtronic's whole answer held the person's name and the pump's serial number,
-- and nothing reads it.
alter table public.carelink_links drop column last_payload;

-- The push function posts to this address: only to the browsers' own services.
alter table public.push_subscriptions add constraint push_subscriptions_endpoint_host
  check (endpoint ~ '^https://([a-z0-9-]+\.)*(googleapis\.com|google\.com|push\.services\.mozilla\.com|push\.apple\.com|notify\.windows\.com)/');

-- What has served its purpose goes, every night.
select cron.schedule(
  'remeed-cleanup',
  '17 3 * * *',
  $$
  delete from public.push_log where sent_at < now() - interval '400 days';
  delete from public.invites where coalesce(used_at, expires_at) < now() - interval '30 days';
  delete from public.invite_attempts where at < now() - interval '1 day';
  delete from cron.job_run_details where end_time < now() - interval '7 days';
  $$
);
