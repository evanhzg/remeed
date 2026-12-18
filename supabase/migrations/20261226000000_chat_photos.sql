-- Photos in chats: one per message, a small JPEG made on the phone (which also drops its
-- location and other metadata), kept in the database next to its message. Whoever can read
-- the message reads its photo; it goes when the message goes. No Storage bucket: the dev
-- database has none, and the photos are small.

alter table public.messages add column photo boolean not null default false;
-- A photo may come without words.
alter table public.messages drop constraint messages_body_check;
alter table public.messages add constraint messages_body_check
  check (char_length(btrim(body)) <= 2000 and (photo or char_length(btrim(body)) >= 1));
grant insert (photo) on public.messages to authenticated;

create table public.message_photos (
  message_id uuid primary key references public.messages (id) on delete cascade,
  -- Base64 of a JPEG (it starts with FF D8 FF), at most about 500 kB.
  data text not null check (char_length(data) <= 700000 and left(data, 4) = '/9j/' and data ~ '^[A-Za-z0-9+/]+={0,2}$'),
  width int not null check (width between 1 and 4096),
  height int not null check (height between 1 and 4096)
);

alter table public.message_photos enable row level security;
create policy "photos: read with their message" on public.message_photos for select to authenticated
  using (exists (select 1 from public.messages m where m.id = message_id and public.thread_visible(m.owner_id, m.thread)));
-- Only to one's own photo message, while one still has the thread.
create policy "photos: author adds" on public.message_photos for insert to authenticated
  with check (exists (
    select 1 from public.messages m
    where m.id = message_id and m.photo and m.author_id = (select auth.uid()) and public.thread_visible(m.owner_id, m.thread)));
revoke all on public.message_photos from anon, authenticated;
grant select, insert (message_id, data, width, height) on public.message_photos to authenticated;

-- At most 600 photos in one person's space (about 100 MB).
create function public.message_photos_limit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  o uuid;
begin
  select owner_id into o from public.messages where id = new.message_id;
  if (select count(*) from public.message_photos p join public.messages m on m.id = p.message_id where m.owner_id = o) >= 600 then
    raise exception 'photo_limit' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
revoke all on function public.message_photos_limit() from public, anon, authenticated;
create trigger message_photos_limit before insert on public.message_photos
for each row execute function public.message_photos_limit();

-- The message and its photo in one go: never one without the other. Runs as the caller,
-- so every rule above applies.
create function public.send_photo(p_owner uuid, p_thread text, p_body text, p_data text, p_width int, p_height int, p_remind_at timestamptz default null)
returns uuid
language plpgsql security invoker set search_path = '' as $$
declare
  v uuid;
begin
  insert into public.messages (owner_id, thread, author_id, body, remind_at, photo)
  values (p_owner, p_thread, (select auth.uid()), btrim(coalesce(p_body, '')), p_remind_at, true)
  returning id into v;
  insert into public.message_photos (message_id, data, width, height) values (v, p_data, p_width, p_height);
  return v;
end;
$$;
revoke all on function public.send_photo(uuid, text, text, text, int, int, timestamptz) from public, anon;
grant execute on function public.send_photo(uuid, text, text, text, int, int, timestamptz) to authenticated;
