-- Edited, pinned and important messages: 20261228000000_chat_edit_pin.sql. One block ending with
-- an exception, so nothing is kept: the expected result is the error "ALL_OK …".
do $$
declare
  o uuid := gen_random_uuid();   -- owner
  m uuid := gen_random_uuid();   -- member: lists
  x uuid := gen_random_uuid();   -- stranger
  msg uuid;
  r record;
  n int;
  ok int := 0;
begin
  insert into auth.users (id, email) values (o, o || '@test.invalid'), (m, m || '@test.invalid'), (x, x || '@test.invalid');
  -- They agreed to be stored online (supabase/tests/consent.sql checks what happens without).
  insert into public.consents (user_id, version, given) select id, 1, true from auth.users where email like '%@test.invalid';
  insert into public.shares (owner_id, member_id, role, scopes) values (o, m, 'editor', '{lists}');

  if has_column_privilege('authenticated', 'public.messages', 'edited_at', 'update')
     or has_column_privilege('authenticated', 'public.messages', 'pinned', 'update')
     or has_column_privilege('authenticated', 'public.messages', 'important', 'update')
     or has_function_privilege('anon', 'public.message_flag(uuid, boolean, boolean)', 'execute') then
    raise exception 'FAIL flags or edited_at writable directly, or flag open signed out';
  end if;
  ok := ok + 1;

  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', m, 'role', 'authenticated')::text, true);
  insert into public.messages (owner_id, thread, author_id, body) values (o, 'list:l1', m, 'Il manque du lait') returning id into msg;

  -- The author changes the words: edited_at is set.
  update public.messages set body = 'Il manque du pain' where id = msg;
  select body, edited_at into r from public.messages where id = msg;
  if r.body <> 'Il manque du pain' or r.edited_at is null then raise exception 'FAIL author edit %', r; end if;
  ok := ok + 1;

  -- Someone else can't change them (no row matches the author's policy).
  perform set_config('request.jwt.claims', json_build_object('sub', o, 'role', 'authenticated')::text, true);
  update public.messages set body = 'autre chose' where id = msg;
  select count(*) into n from public.messages where id = msg and body = 'autre chose';
  if n <> 0 then raise exception 'FAIL owner edited the member''s words'; end if;
  ok := ok + 1;

  -- The owner pins it; the member marks it important; both see both.
  perform public.message_flag(msg, true, null);
  perform set_config('request.jwt.claims', json_build_object('sub', m, 'role', 'authenticated')::text, true);
  perform public.message_flag(msg, null, true);
  select pinned, important, edited_at, body into r from public.messages where id = msg;
  if not r.pinned or not r.important then raise exception 'FAIL flags %', r; end if;
  ok := ok + 1;

  -- A remind_at change leaves edited_at alone.
  update public.messages set remind_at = now() + interval '1 day' where id = msg;
  select edited_at into r from public.messages where id = msg;
  if r.edited_at is null then raise exception 'FAIL edited_at lost'; end if;
  ok := ok + 1;

  -- A stranger can't flag it, nor see it.
  perform set_config('request.jwt.claims', json_build_object('sub', x, 'role', 'authenticated')::text, true);
  begin
    perform public.message_flag(msg, false, false);
    raise exception 'FAIL stranger flagged';
  exception when sqlstate 'P0002' then ok := ok + 1;
  end;

  -- Unpinned again.
  perform set_config('request.jwt.claims', json_build_object('sub', o, 'role', 'authenticated')::text, true);
  perform public.message_flag(msg, false, null);
  select pinned, important into r from public.messages where id = msg;
  if r.pinned or not r.important then raise exception 'FAIL unpin %', r; end if;
  ok := ok + 1;

  raise exception 'ALL_OK %', ok;
end;
$$;
