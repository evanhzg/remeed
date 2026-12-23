-- Goals and steps: store check, old-app guard, privacy. Run after
-- 20261219000000_goals_share.sql (SQL editor or the Management API's database/query).
-- Everything runs in one block that ends with an exception, so nothing it
-- creates is kept: the expected result is the error "ALL_OK …". Any other
-- error names the failed check.
do $$
declare
  o uuid := gen_random_uuid();   -- owner
  m uuid := gen_random_uuid();   -- editor with every scope
  n int;
  t text;
  ok int := 0;
  step int := 0;
begin
  /* ---------- Setup (as the database owner) ---------- */
  insert into auth.users (id, email) values (o, o || '@test.invalid'), (m, m || '@test.invalid');
  -- They agreed to be stored online (supabase/tests/consent.sql checks what happens without).
  insert into public.consents (user_id, version, given) select id, 1, true from auth.users where email like '%@test.invalid';
  insert into public.shares (owner_id, member_id, role, scopes, notify) values
    (o, m, 'editor', '{diabetes,reminders,stock,lists,goals}', '{diabetes,reminders,stock,lists}');

  /* ---------- The store check takes goal and step ---------- */
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', o, 'role', 'authenticated')::text, true);
  perform set_config('request.headers', '{"x-remeed-client":"3"}', true);
  insert into public.records (user_id, store, id, data, updated_at) values
    (o, 'goal', 'g1', '{"id":"g1","title":"Vacances","accent":"blue"}', now()),
    (o, 'step', 's1', '{"id":"s1","goalId":"g1","title":"Logement","kind":"check"}', now()),
    (o, 'step', 's2', '{"id":"s2","goalId":"g1","title":"Valise","kind":"check"}', now()),
    (o, 'list', 'l1', '{"id":"l1","name":"Courses"}', now()),
    (o, 'listItem', 'li1', '{"id":"li1","listId":"l1","text":"lait"}', now());
  ok := ok + 1;
  begin
    insert into public.records (user_id, store, id, data, updated_at) values (o, 'goals', 'x', '{"id":"x"}', now());
    raise exception 'FAIL store check took an unknown store';
  exception when check_violation then ok := ok + 1;
  end;

  /* ---------- Owner reads them ---------- */
  select string_agg(store || '/' || id, ',' order by store, id) into t from public.records where user_id = o and store in ('goal', 'step');
  if t is distinct from 'goal/g1,step/s1,step/s2' then raise exception 'FAIL owner reads %', t; end if;
  ok := ok + 1;

  /* ---------- Old apps can't delete goals or steps ---------- */
  -- Tombstones the way the app sends them: an update with a newer updated_at.
  -- No header (v1 app).
  perform set_config('request.headers', '', true);
  step := step + 1;
  update public.records set data = null, deleted = true, updated_at = now() + make_interval(secs => step) where user_id = o and store = 'goal' and id = 'g1';
  update public.records set data = null, deleted = true, updated_at = now() + make_interval(secs => step) where user_id = o and store = 'step' and id = 's1';
  select count(*) into n from public.records where user_id = o and store in ('goal', 'step') and not deleted;
  if n <> 3 then raise exception 'FAIL an app without the header deleted goals or steps (% left)', n; end if;
  ok := ok + 1;

  -- v2 (knows lists, not goals).
  perform set_config('request.headers', '{"x-remeed-client":"2"}', true);
  step := step + 1;
  update public.records set data = null, deleted = true, updated_at = now() + make_interval(secs => step) where user_id = o and store = 'goal' and id = 'g1';
  update public.records set data = null, deleted = true, updated_at = now() + make_interval(secs => step) where user_id = o and store = 'step' and id = 's1';
  select count(*) into n from public.records where user_id = o and store in ('goal', 'step') and not deleted;
  if n <> 3 then raise exception 'FAIL a v2 app deleted goals or steps (% left)', n; end if;
  ok := ok + 1;

  -- An odd header counts as 0.
  perform set_config('request.headers', '{"x-remeed-client":"abc"}', true);
  step := step + 1;
  update public.records set data = null, deleted = true, updated_at = now() + make_interval(secs => step) where user_id = o and store = 'goal' and id = 'g1';
  select count(*) into n from public.records where user_id = o and store = 'goal' and not deleted;
  if n <> 1 then raise exception 'FAIL an app with an odd header deleted a goal'; end if;
  ok := ok + 1;

  -- An old app still edits them (only deletions are ignored).
  perform set_config('request.headers', '{"x-remeed-client":"2"}', true);
  step := step + 1;
  update public.records set data = '{"id":"s2","goalId":"g1","title":"Valise faite","kind":"check","done":true}', updated_at = now() + make_interval(secs => step) where user_id = o and store = 'step' and id = 's2';
  select data->>'title' into t from public.records where user_id = o and store = 'step' and id = 's2';
  if t is distinct from 'Valise faite' then raise exception 'FAIL an old app could not edit a step'; end if;
  ok := ok + 1;

  /* ---------- v3 deletes them ---------- */
  perform set_config('request.headers', '{"x-remeed-client":"3"}', true);
  step := step + 1;
  update public.records set data = null, deleted = true, updated_at = now() + make_interval(secs => step) where user_id = o and store = 'step' and id = 's1';
  select count(*) into n from public.records where user_id = o and store = 'step' and id = 's1' and deleted;
  if n <> 1 then raise exception 'FAIL a v3 app could not delete a step'; end if;
  -- Compared as a number: '10' is newer than '3'.
  perform set_config('request.headers', '{"x-remeed-client":"10"}', true);
  step := step + 1;
  update public.records set data = null, deleted = true, updated_at = now() + make_interval(secs => step) where user_id = o and store = 'goal' and id = 'g1';
  select count(*) into n from public.records where user_id = o and store = 'goal' and id = 'g1' and deleted;
  if n <> 1 then raise exception 'FAIL a v10 app could not delete a goal'; end if;
  ok := ok + 2;

  /* ---------- The lists guard keeps its rule (< 2) ---------- */
  perform set_config('request.headers', '{"x-remeed-client":"1"}', true);
  step := step + 1;
  update public.records set data = null, deleted = true, updated_at = now() + make_interval(secs => step) where user_id = o and store = 'listItem' and id = 'li1';
  select count(*) into n from public.records where user_id = o and store = 'listItem' and not deleted;
  if n <> 1 then raise exception 'FAIL a v1 app deleted a list entry'; end if;
  perform set_config('request.headers', '{"x-remeed-client":"2"}', true);
  step := step + 1;
  update public.records set data = null, deleted = true, updated_at = now() + make_interval(secs => step) where user_id = o and store = 'listItem' and id = 'li1';
  update public.records set data = null, deleted = true, updated_at = now() + make_interval(secs => step) where user_id = o and store = 'list' and id = 'l1';
  select count(*) into n from public.records where user_id = o and store in ('list', 'listItem') and not deleted;
  if n <> 0 then raise exception 'FAIL a v2 app could not delete lists (% left)', n; end if;
  ok := ok + 2;

  -- Stale writes are still dropped.
  update public.records set data = '{"id":"s2","title":"Old"}', updated_at = '2000-01-01' where user_id = o and store = 'step' and id = 's2';
  select data->>'title' into t from public.records where user_id = o and store = 'step' and id = 's2';
  if t is distinct from 'Valise faite' then raise exception 'FAIL stale write applied'; end if;
  ok := ok + 1;

  /* ---------- A circle member with every scope sees and writes no unshared goal ---------- */
  perform set_config('request.jwt.claims', json_build_object('sub', m, 'role', 'authenticated')::text, true);
  perform set_config('request.headers', '{"x-remeed-client":"3"}', true);
  select count(*) into n from public.records where user_id = o and store in ('goal', 'step');
  if n <> 0 then raise exception 'FAIL member reads % rows of an unshared goal', n; end if;
  select count(*) into n from public.records where user_id = o and store = 'list';
  if n <> 1 then raise exception 'FAIL member lost the shared lists (% rows)', n; end if;
  ok := ok + 2;
  begin
    insert into public.records (user_id, store, id, data, updated_at) values (o, 'goal', 'g9', '{"id":"g9","title":"Added by m"}', now());
    raise exception 'FAIL member added a goal';
  exception when insufficient_privilege then ok := ok + 1;
  end;
  begin
    insert into public.records (user_id, store, id, data, updated_at) values (o, 'step', 's9', '{"id":"s9","goalId":"g1"}', now());
    raise exception 'FAIL member added a step';
  exception when insufficient_privilege then ok := ok + 1;
  end;
  update public.records set data = '{"id":"s2","title":"Changed by m"}', updated_at = now() + interval '1 day' where user_id = o and store = 'step' and id = 's2';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL member changed a step'; end if;
  ok := ok + 1;

  /* ---------- Owner still reads them ---------- */
  perform set_config('request.jwt.claims', json_build_object('sub', o, 'role', 'authenticated')::text, true);
  select string_agg(store || '/' || id || ':' || deleted, ',' order by store, id) into t from public.records where user_id = o and store in ('goal', 'step');
  if t is distinct from 'goal/g1:true,step/s1:true,step/s2:false' then raise exception 'FAIL owner reads %', t; end if;
  ok := ok + 1;

  raise exception 'ALL_OK % checks', ok;
end;
$$;
