-- Every 5 minutes, ask the push function to send what is due. The secret lives in Vault
-- (push_cron_secret) and must match the function secret PUSH_CRON_SECRET.
-- <project-ref> is replaced with the project ref when applied.
select cron.schedule('remeed-push', '*/5 * * * *', $cron$
  select net.http_post(
    url := 'https://<project-ref>.supabase.co/functions/v1/push',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret',
      (select decrypted_secret from vault.decrypted_secrets where name = 'push_cron_secret')),
    body := '{}'::jsonb,
    timeout_milliseconds := 30000
  );
$cron$);
select (select count(*) from auth.users) as users, (select count(*) from public.push_subscriptions) as subs, (select count(*) from public.push_log) as log, (select schedule from cron.job where jobname = 'remeed-push') as schedule;
