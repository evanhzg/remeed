-- Chat notifications at once, instead of at the next 5-minute cron run: each new
-- message asks the push function to send its pushes. The cron stays as a backup,
-- and push_log keeps the two from sending twice. Same secret as the remeed-push
-- cron job (Vault push_cron_secret). <project-ref> is replaced with the project
-- ref when applied.
--
-- The owner also hears about their own elements: they start following a thread
-- when someone else first writes in it, and can turn that off like anyone.

create function public.messages_after_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- Neither step may ever stop the message itself.
  begin
    if new.author_id <> new.owner_id and not exists (
      select 1 from public.messages m
      where m.owner_id = new.owner_id and m.thread = new.thread and m.author_id <> m.owner_id and m.id <> new.id
    ) then
      insert into public.thread_follows (user_id, owner_id, thread)
      values (new.owner_id, new.owner_id, new.thread)
      on conflict do nothing;
    end if;
  exception when others then
    raise warning 'chat follow failed: %', sqlerrm;
  end;
  begin
    -- pg_net only queues the request, sent after the commit.
    perform net.http_post(
      url := 'https://<project-ref>.supabase.co/functions/v1/push',
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret',
        (select decrypted_secret from vault.decrypted_secrets where name = 'push_cron_secret')),
      body := jsonb_build_object('message', new.id),
      timeout_milliseconds := 30000
    );
  exception when others then
    raise warning 'chat push failed: %', sqlerrm;
  end;
  return null;
end;
$$;
revoke all on function public.messages_after_insert() from public, anon, authenticated;

create trigger messages_after_insert after insert on public.messages
for each row execute function public.messages_after_insert();

-- Threads where someone else already wrote: their owner follows from now on.
insert into public.thread_follows (user_id, owner_id, thread)
select distinct owner_id, owner_id, thread from public.messages where author_id <> owner_id
on conflict do nothing;
