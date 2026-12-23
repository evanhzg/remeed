-- Photos in chats: 20261226000000_chat_photos.sql. Run after it (SQL editor or the
-- Management API's database/query). One block that ends with an exception, so nothing it
-- creates is kept: the expected result is the error "ALL_OK …".
do $$
declare
  o uuid := gen_random_uuid();   -- owner
  m uuid := gen_random_uuid();   -- member: reminders
  s uuid := gen_random_uuid();   -- member: stock only
  x uuid := gen_random_uuid();   -- stranger
  pic text := '/9j/4AAQSkZJRgABAQ==';
  msg uuid;
  own uuid;
  n int;
  ok int := 0;
begin
  insert into auth.users (id, email) values
    (o, o || '@test.invalid'), (m, m || '@test.invalid'), (s, s || '@test.invalid'), (x, x || '@test.invalid');
  -- They agreed to be stored online (supabase/tests/consent.sql checks what happens without).
  insert into public.consents (user_id, version, given) select id, 1, true from auth.users where email like '%@test.invalid';
  insert into public.shares (owner_id, member_id, role, scopes) values (o, m, 'viewer', '{reminders}'), (o, s, 'viewer', '{stock}');

  if has_function_privilege('anon', 'public.send_photo(uuid, text, text, text, int, int, timestamptz, uuid, uuid)', 'execute')
     or has_function_privilege('authenticated', 'public.message_photos_limit()', 'execute') then
    raise exception 'FAIL clients may run what they should not';
  end if;
  if has_table_privilege('authenticated', 'public.message_photos', 'update')
     or has_table_privilege('authenticated', 'public.message_photos', 'delete')
     or has_table_privilege('anon', 'public.message_photos', 'select') then
    raise exception 'FAIL photos can be changed, deleted or read signed out';
  end if;
  ok := ok + 1;

  -- A member with the thread sends a photo without words.
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', m, 'role', 'authenticated')::text, true);
  msg := public.send_photo(o, 'reminder:r1', '  ', pic, 640, 480);
  select count(*) into n from public.messages where id = msg and photo and body = '' and author_id = m;
  if n <> 1 then raise exception 'FAIL the photo message is not as sent'; end if;
  ok := ok + 1;

  -- The owner sees it; a member without reminders and a stranger don't.
  perform set_config('request.jwt.claims', json_build_object('sub', o, 'role', 'authenticated')::text, true);
  select count(*) into n from public.message_photos where message_id = msg and data = pic and width = 640;
  if n <> 1 then raise exception 'FAIL the owner does not see the photo'; end if;
  ok := ok + 1;
  perform set_config('request.jwt.claims', json_build_object('sub', s, 'role', 'authenticated')::text, true);
  select count(*) into n from public.message_photos;
  if n <> 0 then raise exception 'FAIL a stock-only member sees % photos', n; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', x, 'role', 'authenticated')::text, true);
  select count(*) into n from public.message_photos;
  if n <> 0 then raise exception 'FAIL a stranger sees % photos', n; end if;
  ok := ok + 1;

  -- Neither can send one there.
  foreach own in array array[s, x] loop
    perform set_config('request.jwt.claims', json_build_object('sub', own, 'role', 'authenticated')::text, true);
    begin
      perform public.send_photo(o, 'reminder:r1', 'hi', pic, 10, 10);
      raise exception 'FAIL someone without the thread sent a photo';
    exception when insufficient_privilege then ok := ok + 1;
    end;
  end loop;

  -- Not a JPEG, or too big: refused, and no message is left behind.
  perform set_config('request.jwt.claims', json_build_object('sub', m, 'role', 'authenticated')::text, true);
  begin
    perform public.send_photo(o, 'reminder:r1', 'png', 'iVBORw0KGgo=', 10, 10);
    raise exception 'FAIL a PNG was taken';
  exception when check_violation then ok := ok + 1;
  end;
  begin
    perform public.send_photo(o, 'reminder:r1', 'big', '/9j/' || repeat('A', 700000), 10, 10);
    raise exception 'FAIL a huge photo was taken';
  exception when check_violation then ok := ok + 1;
  end;
  begin
    perform public.send_photo(o, 'reminder:r1', 'script', '/9j/<script>', 10, 10);
    raise exception 'FAIL a photo that is not base64 was taken';
  exception when check_violation then ok := ok + 1;
  end;
  select count(*) into n from public.messages where owner_id = o;
  if n <> 1 then raise exception 'FAIL a refused photo left % messages', n; end if;
  ok := ok + 1;

  -- An empty message without a photo is still refused.
  begin
    insert into public.messages (owner_id, thread, body) values (o, 'reminder:r1', ' ');
    raise exception 'FAIL an empty message was taken';
  exception when check_violation then ok := ok + 1;
  end;

  -- No photo on someone else's message.
  perform set_config('request.jwt.claims', json_build_object('sub', o, 'role', 'authenticated')::text, true);
  insert into public.messages (owner_id, thread, body, photo) values (o, 'reminder:r1', '', true) returning id into own;
  perform set_config('request.jwt.claims', json_build_object('sub', m, 'role', 'authenticated')::text, true);
  begin
    insert into public.message_photos (message_id, data, width, height) values (own, pic, 10, 10);
    raise exception 'FAIL a photo was put on another person''s message';
  exception when insufficient_privilege then ok := ok + 1;
  end;
  -- Nor a second one on one's own.
  begin
    insert into public.message_photos (message_id, data, width, height) values (msg, pic, 10, 10);
    raise exception 'FAIL a second photo was taken';
  exception when unique_violation then ok := ok + 1;
  end;

  -- The photo goes with its message.
  delete from public.messages where id = msg;
  perform set_config('role', 'postgres', true);
  select count(*) into n from public.message_photos where message_id = msg;
  if n <> 0 then raise exception 'FAIL the photo outlived its message'; end if;
  ok := ok + 1;

  -- At most 600 in one space.
  insert into public.messages (id, owner_id, thread, author_id, body, photo)
  select gen_random_uuid(), o, 'reminder:r1', o, '', true from generate_series(1, 600);
  insert into public.message_photos (message_id, data, width, height)
  select id, pic, 10, 10 from public.messages where owner_id = o and photo and id <> own;
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', m, 'role', 'authenticated')::text, true);
  begin
    perform public.send_photo(o, 'reminder:r1', 'one more', pic, 10, 10);
    raise exception 'FAIL the 601st photo was taken';
  exception when raise_exception then
    if sqlerrm <> 'photo_limit' then raise; end if;
    ok := ok + 1;
  end;

  raise exception 'ALL_OK % checks', ok;
end;
$$;
