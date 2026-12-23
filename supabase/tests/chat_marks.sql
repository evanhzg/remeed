-- Suggestion marks: 20261227000000_chat_marks.sql. One block ending with an exception, so
-- nothing is kept: the expected result is the error "ALL_OK …".
do $$
declare
  o uuid := gen_random_uuid();   -- owner
  m uuid := gen_random_uuid();   -- member: lists
  s uuid := gen_random_uuid();   -- member: stock only
  x uuid := gen_random_uuid();   -- stranger
  msg uuid;
  n int;
  ok int := 0;
begin
  insert into auth.users (id, email) values
    (o, o || '@test.invalid'), (m, m || '@test.invalid'), (s, s || '@test.invalid'), (x, x || '@test.invalid');
  -- They agreed to be stored online (supabase/tests/consent.sql checks what happens without).
  insert into public.consents (user_id, version, given) select id, 1, true from auth.users where email like '%@test.invalid';
  insert into public.shares (owner_id, member_id, role, scopes) values (o, m, 'editor', '{lists}'), (o, s, 'viewer', '{stock}');

  if has_table_privilege('authenticated', 'public.message_marks', 'update') or has_table_privilege('anon', 'public.message_marks', 'select') then
    raise exception 'FAIL marks can be changed, or read signed out';
  end if;
  ok := ok + 1;

  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', o, 'role', 'authenticated')::text, true);
  insert into public.messages (owner_id, thread, body) values (o, 'list:l1', 'Il manque /lait et /pain') returning id into msg;

  -- A member with the thread marks one; the owner sees it.
  perform set_config('request.jwt.claims', json_build_object('sub', m, 'role', 'authenticated')::text, true);
  insert into public.message_marks (message_id, tag, owner_id, state) values (msg, 'lait', o, 'added');
  perform set_config('request.jwt.claims', json_build_object('sub', o, 'role', 'authenticated')::text, true);
  select count(*) into n from public.message_marks where message_id = msg and by_id = m;
  if n <> 1 then raise exception 'FAIL the owner does not see the mark'; end if;
  ok := ok + 1;

  -- One mark per suggestion.
  begin
    insert into public.message_marks (message_id, tag, owner_id, state) values (msg, 'lait', o, 'refused');
    raise exception 'FAIL a second mark was taken';
  exception when unique_violation then ok := ok + 1;
  end;

  -- Someone else's mark can't be taken back.
  delete from public.message_marks where message_id = msg and tag = 'lait';
  select count(*) into n from public.message_marks where message_id = msg;
  if n <> 1 then raise exception 'FAIL the owner removed a member''s mark'; end if;
  ok := ok + 1;

  -- Without the thread: nothing seen, nothing marked.
  foreach x in array array[s, x] loop
    perform set_config('request.jwt.claims', json_build_object('sub', x, 'role', 'authenticated')::text, true);
    select count(*) into n from public.message_marks;
    if n <> 0 then raise exception 'FAIL someone without the thread sees % marks', n; end if;
    begin
      insert into public.message_marks (message_id, tag, owner_id, state) values (msg, 'pain', o, 'refused');
      raise exception 'FAIL someone without the thread marked';
    exception when insufficient_privilege then ok := ok + 1;
    end;
  end loop;

  -- Nor in someone's name, nor under another owner.
  perform set_config('request.jwt.claims', json_build_object('sub', m, 'role', 'authenticated')::text, true);
  begin
    insert into public.message_marks (message_id, tag, owner_id, state, by_id) values (msg, 'pain', o, 'refused', o);
    raise exception 'FAIL a mark was made in someone else''s name';
  exception when insufficient_privilege then ok := ok + 1;
  end;
  begin
    insert into public.message_marks (message_id, tag, owner_id, state) values (msg, 'pain', m, 'refused');
    raise exception 'FAIL a mark was put under another owner';
  exception when insufficient_privilege then ok := ok + 1;
  end;

  -- Its author takes it back; it goes with its message.
  delete from public.message_marks where message_id = msg and tag = 'lait';
  select count(*) into n from public.message_marks where message_id = msg;
  if n <> 0 then raise exception 'FAIL the author could not take the mark back'; end if;
  insert into public.message_marks (message_id, tag, owner_id, state) values (msg, 'pain', o, 'refused');
  perform set_config('role', 'postgres', true);
  delete from public.messages where id = msg;
  select count(*) into n from public.message_marks where message_id = msg;
  if n <> 0 then raise exception 'FAIL a mark outlived its message'; end if;
  ok := ok + 1;

  raise exception 'ALL_OK % checks', ok;
end;
$$;
