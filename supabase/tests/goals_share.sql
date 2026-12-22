-- Sharing a goal with the circle. Run after 20261219000000_goals_share.sql
-- (SQL editor or the Management API's database/query). Everything runs in one
-- block that ends with an exception, so nothing it creates is kept: the expected
-- result is the error "ALL_OK …". Any other error names the failed check.
do $$
declare
  o uuid := gen_random_uuid();   -- owner
  e uuid := gen_random_uuid();   -- editor with the goals scope
  v uuid := gen_random_uuid();   -- viewer with the goals scope
  x uuid := gen_random_uuid();   -- editor with every scope but goals
  n int;
  t text;
  ok int := 0;
begin
  /* ---------- Setup (as the database owner) ---------- */
  insert into auth.users (id, email) values
    (o, o || '@test.invalid'), (e, e || '@test.invalid'), (v, v || '@test.invalid'), (x, x || '@test.invalid');
  -- They agreed to be stored online (supabase/tests/consent.sql checks what happens without).
  insert into public.consents (user_id, version, given) select id, 1, true from auth.users where email like '%@test.invalid';
  insert into public.shares (owner_id, member_id, role, scopes, notify) values
    (o, e, 'editor', '{goals}', '{}'),
    (o, v, 'viewer', '{goals}', '{}'),
    (o, x, 'editor', '{diabetes,reminders,stock,lists}', '{}');
  insert into public.invites (code_hash, owner_id, role, scopes) values (repeat('d', 64), o, 'viewer', '{goals}');
  insert into public.records (user_id, store, id, data, updated_at) values
    (o, 'goal', 'g1', '{"id":"g1","title":"Shared","shared":true}', now()),
    (o, 'goal', 'g2', '{"id":"g2","title":"Private"}', now()),
    (o, 'step', 's1', '{"id":"s1","goalId":"g1","title":"A","kind":"check"}', now()),
    (o, 'step', 's2', '{"id":"s2","goalId":"g2","title":"B","kind":"check"}', now()),
    (o, 'step', 's3', '{"id":"s3","goalId":"nowhere","title":"C","kind":"check"}', now());
  insert into public.messages (owner_id, thread, author_id, body) values
    (o, 'goal:g1', o, 'on shared'), (o, 'goal:g2', o, 'on private');
  ok := ok + 1;

  perform set_config('role', 'authenticated', true);
  perform set_config('request.headers', '{"x-remeed-client":"3"}', true);

  /* ---------- Reading ---------- */
  perform set_config('request.jwt.claims', json_build_object('sub', v, 'role', 'authenticated')::text, true);
  select string_agg(store || '/' || id, ',' order by store, id) into t from public.records where user_id = o;
  if t is distinct from 'goal/g1,step/s1' then raise exception 'FAIL viewer reads %', t; end if;
  select string_agg(body, ',' order by body) into t from public.messages where owner_id = o;
  if t is distinct from 'on shared' then raise exception 'FAIL viewer reads messages %', t; end if;
  ok := ok + 2;

  perform set_config('request.jwt.claims', json_build_object('sub', x, 'role', 'authenticated')::text, true);
  select count(*) into n from public.records where user_id = o;
  if n <> 0 then raise exception 'FAIL without the goals scope reads % rows', n; end if;
  select count(*) into n from public.messages where owner_id = o;
  if n <> 0 then raise exception 'FAIL without the goals scope reads % messages', n; end if;
  begin
    insert into public.thread_follows (user_id, owner_id, thread) values (x, o, 'goal:g1');
    raise exception 'FAIL followed a goal without the goals scope';
  exception when insufficient_privilege then ok := ok + 1;
  end;
  update public.records set data = '{"id":"s1","goalId":"g1","title":"x"}' where user_id = o and id = 's1';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL editor without the goals scope changed a step'; end if;
  ok := ok + 3;

  /* ---------- A viewer changes nothing, and chats on shared goals only ---------- */
  perform set_config('request.jwt.claims', json_build_object('sub', v, 'role', 'authenticated')::text, true);
  update public.records set data = '{"id":"s1","goalId":"g1","title":"A","kind":"check","done":true}' where user_id = o and id = 's1';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL viewer updated a step'; end if;
  begin
    insert into public.records (user_id, store, id, data, updated_at) values (o, 'step', 's8', '{"id":"s8","goalId":"g1"}', now());
    raise exception 'FAIL viewer added a step';
  exception when insufficient_privilege then ok := ok + 1;
  end;
  insert into public.messages (owner_id, thread, author_id, body) values (o, 'goal:g1', v, 'from viewer');
  insert into public.thread_follows (user_id, owner_id, thread) values (v, o, 'goal:g1');
  begin
    insert into public.messages (owner_id, thread, author_id, body) values (o, 'goal:g2', v, 'sneaky');
    raise exception 'FAIL wrote on an unshared goal';
  exception when insufficient_privilege then ok := ok + 1;
  end;
  begin
    insert into public.thread_follows (user_id, owner_id, thread) values (v, o, 'goal:g2');
    raise exception 'FAIL followed an unshared goal';
  exception when insufficient_privilege then ok := ok + 1;
  end;
  ok := ok + 2;

  /* ---------- An editor acts on shared goals only ---------- */
  perform set_config('request.jwt.claims', json_build_object('sub', e, 'role', 'authenticated')::text, true);
  -- The way the app writes: an upsert.
  insert into public.records (user_id, store, id, data, updated_at) values
    (o, 'step', 's1', '{"id":"s1","goalId":"g1","title":"A","kind":"check","done":true}', now())
    on conflict (user_id, store, id) do update set data = excluded.data, updated_at = excluded.updated_at;
  select data->>'done' into t from public.records where user_id = o and store = 'step' and id = 's1';
  if t is distinct from 'true' then raise exception 'FAIL editor could not tick a shared step'; end if;
  ok := ok + 1;
  update public.records set data = '{"id":"s2","goalId":"g2","title":"Changed"}' where user_id = o and id = 's2';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL editor updated a step of an unshared goal'; end if;
  update public.records set data = '{"id":"g2","title":"Private","shared":true}' where user_id = o and id = 'g2';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL editor shared a goal'; end if;
  ok := ok + 2;
  begin
    update public.records set data = '{"id":"g1","title":"Shared","shared":false}' where user_id = o and id = 'g1';
    raise exception 'FAIL editor unshared a goal';
  exception when insufficient_privilege then ok := ok + 1;
  end;
  begin
    update public.records set data = '{"id":"s1","goalId":"g2","title":"A"}' where user_id = o and id = 's1';
    raise exception 'FAIL editor moved a step into an unshared goal';
  exception when insufficient_privilege then ok := ok + 1;
  end;
  begin
    insert into public.records (user_id, store, id, data, updated_at) values (o, 'step', 's9', '{"id":"s9","goalId":"g2"}', now());
    raise exception 'FAIL editor added a step to an unshared goal';
  exception when insufficient_privilege then ok := ok + 1;
  end;

  /* ---------- The owner sees everything of their own ---------- */
  perform set_config('request.jwt.claims', json_build_object('sub', o, 'role', 'authenticated')::text, true);
  select count(*) into n from public.records where user_id = o;
  if n <> 5 then raise exception 'FAIL owner reads % rows', n; end if;
  select count(*) into n from public.messages where owner_id = o;
  if n <> 3 then raise exception 'FAIL owner reads % messages', n; end if;
  insert into public.messages (owner_id, thread, author_id, body) values (o, 'goal:g2', o, 'note to self');
  insert into public.thread_follows (user_id, owner_id, thread) values (o, o, 'goal:g2');
  ok := ok + 3;

  /* ---------- Unsharing takes it all back ---------- */
  update public.records set data = '{"id":"g1","title":"Shared"}', updated_at = now() + interval '1 second' where user_id = o and store = 'goal' and id = 'g1';
  perform set_config('request.jwt.claims', json_build_object('sub', v, 'role', 'authenticated')::text, true);
  select count(*) into n from public.records where user_id = o;
  if n <> 0 then raise exception 'FAIL viewer still reads % rows after unsharing', n; end if;
  select count(*) into n from public.messages where owner_id = o;
  if n <> 0 then raise exception 'FAIL viewer still reads % messages after unsharing', n; end if;
  ok := ok + 2;

  raise exception 'ALL_OK % checks', ok;
end;
$$;
