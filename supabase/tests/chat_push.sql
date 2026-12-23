-- Instant chat pushes: the trigger of 20261218010000_chat_push.sql. Run after it
-- (SQL editor or the Management API's database/query). Everything runs in one
-- block that ends with an exception, so nothing it creates is kept (and no
-- request is sent): the expected result is the error "ALL_OK …".
do $$
declare
  o uuid := gen_random_uuid();   -- owner
  m uuid := gen_random_uuid();   -- member: reminders
  x uuid := gen_random_uuid();   -- stranger
  msg uuid;
  n int;
  ok int := 0;
begin
  insert into auth.users (id, email) values
    (o, o || '@test.invalid'), (m, m || '@test.invalid'), (x, x || '@test.invalid');
  -- They agreed to be stored online (supabase/tests/consent.sql checks what happens without).
  insert into public.consents (user_id, version, given) select id, 1, true from auth.users where email like '%@test.invalid';
  insert into public.shares (owner_id, member_id, role, scopes) values (o, m, 'viewer', '{reminders}');

  if has_function_privilege('authenticated', 'public.messages_after_insert()', 'execute')
     or has_function_privilege('anon', 'public.messages_after_insert()', 'execute') then
    raise exception 'FAIL clients may execute the trigger function';
  end if;
  ok := ok + 1;

  -- The owner's own message follows nothing by itself.
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', o, 'role', 'authenticated')::text, true);
  insert into public.messages (owner_id, thread, body) values (o, 'reminder:r1', 'note');
  select count(*) into n from public.thread_follows where owner_id = o;
  if n <> 0 then raise exception 'FAIL own message added % follows', n; end if;
  ok := ok + 1;

  -- A member's first message: the owner now follows.
  perform set_config('request.jwt.claims', json_build_object('sub', m, 'role', 'authenticated')::text, true);
  insert into public.messages (owner_id, thread, body) values (o, 'reminder:r1', 'hello') returning id into msg;
  perform set_config('request.jwt.claims', json_build_object('sub', o, 'role', 'authenticated')::text, true);
  select count(*) into n from public.thread_follows where user_id = o and thread = 'reminder:r1';
  if n <> 1 then raise exception 'FAIL owner does not follow after a member wrote'; end if;
  ok := ok + 1;

  -- Turned off, it stays off.
  delete from public.thread_follows where user_id = o and thread = 'reminder:r1';
  perform set_config('request.jwt.claims', json_build_object('sub', m, 'role', 'authenticated')::text, true);
  insert into public.messages (owner_id, thread, body) values (o, 'reminder:r1', 'again');
  perform set_config('request.jwt.claims', json_build_object('sub', o, 'role', 'authenticated')::text, true);
  select count(*) into n from public.thread_follows where user_id = o;
  if n <> 0 then raise exception 'FAIL the owner was made to follow again'; end if;
  ok := ok + 1;

  -- A refused message stays refused.
  perform set_config('request.jwt.claims', json_build_object('sub', x, 'role', 'authenticated')::text, true);
  begin
    insert into public.messages (owner_id, thread, body) values (o, 'reminder:r1', 'intrus');
    raise exception 'FAIL a stranger wrote';
  exception when insufficient_privilege then ok := ok + 1;
  end;

  -- One request queued per message, naming it.
  perform set_config('role', 'postgres', true);
  select count(*) into n from net.http_request_queue
  where url like '%/functions/v1/push' and convert_from(body, 'UTF8')::jsonb ->> 'message' = msg::text;
  if n <> 1 then raise exception 'FAIL % requests queued for the message', n; end if;
  ok := ok + 1;

  raise exception 'ALL_OK % checks', ok;
end;
$$;
