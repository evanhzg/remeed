-- Check-ins, questionnaires, support plan: store check, old-app guard, privacy.
-- Run after 20261223000000_care.sql. Nothing is kept: the expected result is the
-- error "ALL_OK …"; any other error names the failed check.
do $$
declare
  o uuid := gen_random_uuid();   -- owner
  m uuid := gen_random_uuid();   -- editor with every scope
  n int;
  ok int := 0;
  step int := 0;
  v text;
begin
  insert into auth.users (id, email) values (o, o || '@test.invalid'), (m, m || '@test.invalid');
  -- They agreed to be stored online (supabase/tests/consent.sql checks what happens without).
  insert into public.consents (user_id, version, given) select id, 1, true from auth.users where email like '%@test.invalid';
  insert into public.shares (owner_id, member_id, role, scopes, notify) values
    (o, m, 'editor', '{diabetes,reminders,stock,lists,goals}', '{diabetes,reminders,stock,lists}');

  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', o, 'role', 'authenticated')::text, true);
  perform set_config('request.headers', '{"x-remeed-client":"4"}', true);
  insert into public.records (user_id, store, id, data, updated_at) values
    (o, 'track', 't1', '{"id":"t1","kind":"check","values":{"mood":3}}', now()),
    (o, 'track', 't2', '{"id":"t2","kind":"phq9"}', now()),
    (o, 'settings', 'care', '{"conditions":[],"measures":[]}', now()),
    (o, 'goal', 'g1', '{"id":"g1"}', now()),
    (o, 'list', 'l1', '{"id":"l1"}', now());
  ok := ok + 1;
  begin
    insert into public.records (user_id, store, id, data, updated_at) values (o, 'tracks', 'x', '{}', now());
    raise exception 'FAIL store check took an unknown store';
  exception when check_violation then ok := ok + 1;
  end;

  -- Apps that don't know check-ins can't delete them.
  foreach v in array array['', '{"x-remeed-client":"3"}', '{"x-remeed-client":"abc"}'] loop
    perform set_config('request.headers', v, true);
    step := step + 1;
    update public.records set data = null, deleted = true, updated_at = now() + make_interval(secs => step) where user_id = o and store = 'track';
    select count(*) into n from public.records where user_id = o and store = 'track' and not deleted;
    if n <> 2 then raise exception 'FAIL an older app (%) deleted check-ins', v; end if;
    ok := ok + 1;
  end loop;

  -- The earlier guards are still there: goals from 3, lists from 2.
  perform set_config('request.headers', '{"x-remeed-client":"2"}', true);
  update public.records set data = null, deleted = true, updated_at = now() + interval '20 seconds' where user_id = o and store = 'goal';
  select count(*) into n from public.records where user_id = o and store = 'goal' and not deleted;
  if n <> 1 then raise exception 'FAIL a v2 app deleted a goal'; end if;
  perform set_config('request.headers', '{"x-remeed-client":"1"}', true);
  update public.records set data = null, deleted = true, updated_at = now() + interval '20 seconds' where user_id = o and store = 'list';
  select count(*) into n from public.records where user_id = o and store = 'list' and not deleted;
  if n <> 1 then raise exception 'FAIL a v1 app deleted a list'; end if;
  ok := ok + 2;

  -- v4 deletes one.
  perform set_config('request.headers', '{"x-remeed-client":"4"}', true);
  update public.records set data = null, deleted = true, updated_at = now() + interval '30 seconds' where user_id = o and store = 'track' and id = 't2';
  select count(*) into n from public.records where user_id = o and store = 'track' and deleted;
  if n <> 1 then raise exception 'FAIL a v4 app could not delete a check-in'; end if;
  ok := ok + 1;

  -- An editor with every scope sees and writes none of it.
  perform set_config('request.jwt.claims', json_build_object('sub', m, 'role', 'authenticated')::text, true);
  select count(*) into n from public.records where user_id = o and (store = 'track' or (store = 'settings' and id = 'care'));
  if n <> 0 then raise exception 'FAIL a member reads % private rows', n; end if;
  select count(*) into n from public.records where user_id = o and store = 'list';
  if n <> 1 then raise exception 'FAIL the member lost the shared lists'; end if;
  ok := ok + 2;
  begin
    insert into public.records (user_id, store, id, data, updated_at) values (o, 'track', 't9', '{}', now());
    raise exception 'FAIL a member added a check-in';
  exception when insufficient_privilege then ok := ok + 1;
  end;
  update public.records set data = '{}', updated_at = now() + interval '1 day' where user_id = o and (store = 'track' or (store = 'settings' and id = 'care'));
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL a member changed % private rows', n; end if;
  ok := ok + 1;
  begin
    delete from public.records where user_id = o and store = 'track';
    raise exception 'FAIL a member deleted check-ins';
  exception when insufficient_privilege then ok := ok + 1;
  end;

  raise exception 'ALL_OK %', ok;
end;
$$;
