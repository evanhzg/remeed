-- Chat messages: their author changes the words (the server notes when: edited_at), and anyone
-- who reads the thread pins a message or marks it important, for everyone (message_flag).

alter table public.messages
  add column edited_at timestamptz,
  add column pinned boolean not null default false,
  add column important boolean not null default false;

-- edited_at is the server's: set when the words change, never by hand.
create function public.messages_before_update() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.body is distinct from old.body then
    new.edited_at := now();
  else
    new.edited_at := old.edited_at;
  end if;
  return new;
end;
$$;
revoke all on function public.messages_before_update() from public, anon, authenticated;
create trigger messages_before_update before update on public.messages
for each row execute function public.messages_before_update();

-- The words: by the author only ("messages: author sets reminder" allows the author alone).
grant update (body) on public.messages to authenticated;

-- Pinned and important: anyone who can read the thread; only those two columns change.
create function public.message_flag(p_id uuid, p_pinned boolean default null, p_important boolean default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  o uuid;
  t text;
begin
  select owner_id, thread into o, t from public.messages where id = p_id;
  if o is null or (select auth.uid()) is null or not public.thread_visible(o, t) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  update public.messages
  set pinned = coalesce(p_pinned, pinned), important = coalesce(p_important, important)
  where id = p_id;
end;
$$;
revoke all on function public.message_flag(uuid, boolean, boolean) from public, anon;
grant execute on function public.message_flag(uuid, boolean, boolean) to authenticated;
