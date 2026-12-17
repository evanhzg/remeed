-- Timers ring as a push when the app is closed: the push function now runs every
-- minute instead of every 5 (a timer's push is sent within ~1 minute of its end).
-- Keeps the command of 20261215020000_push_cron.sql (URL with <project-ref>, Vault
-- secret push_cron_secret); only the schedule changes. push_log keeps every
-- notification to once, so the extra runs send nothing twice.
select cron.alter_job((select jobid from cron.job where jobname = 'remeed-push'), schedule := '* * * * *');
