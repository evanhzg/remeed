-- Dev accounts: access rules. Run after 20270102000000_dev_accounts.sql (SQL editor, or the Management
-- API's database/query). Everything runs in one block that ends with an exception, so nothing it
-- creates is kept: the expected result is the error "ALL_OK …". Any other error names the failed check.
do $$
declare
  d uuid := gen_random_uuid();  -- the dev account
  r uuid := gen_random_uuid();  -- a real one, in a circle with it both ways
  z uuid := gen_random_uuid();  -- another real one, in r's circle
  n int;
  ok int := 0;
  who uuid;
begin
  delete from public.app_config where key = 'env'; -- as on production, wherever this runs
  insert into auth.users (id, email) values (d, d || '@test.invalid'), (r, r || '@test.invalid'), (z, z || '@test.invalid');
  insert into public.consents (user_id, version, given) values (d, 1, true), (r, 1, true), (z, 1, true);
  insert into public.profiles (user_id, name) values (d, 'Dev'), (r, 'Real'), (z, 'Other');
  insert into public.shares (owner_id, member_id, role, scopes) values
    (d, r, 'editor', '{reminders,stock}'), (r, d, 'editor', '{reminders,stock}'), (r, z, 'viewer', '{reminders}');
  insert into public.records (user_id, store, id, data, updated_at) values
    (d, 'reminder', 'x', '{"id":"x"}', now()), (r, 'reminder', 'x', '{"id":"x"}', now());
  insert into public.messages (owner_id, thread, author_id, body) values
    (r, 'reminder:x', d, 'from dev'), (r, 'reminder:x', r, 'from real'), (d, 'reminder:x', r, 'on dev');
  insert into auth.sessions (id, user_id, created_at, updated_at) values (gen_random_uuid(), d, now(), now()), (gen_random_uuid(), r, now(), now());

  /* ---------- Before the flag: an ordinary account ---------- */
  perform set_config('request.jwt.claims', json_build_object('sub', r, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  select count(*) into n from public.shares;
  if n <> 3 then raise exception 'FAIL real reads % shares before', n; end if;
  select count(*) into n from public.records;
  if n <> 2 then raise exception 'FAIL real reads % records before', n; end if;
  -- Nobody flags from the app.
  begin
    insert into public.account_flags (user_id, dev) values (d, true);
    raise exception 'FAIL flagged from the app';
  exception when insufficient_privilege then null; end;
  begin
    perform public.set_dev(d || '@test.invalid');
    raise exception 'FAIL set_dev from the app';
  exception when insufficient_privilege then null; end;
  begin
    perform 1 from public.account_flags;
    raise exception 'FAIL flags read from the app';
  exception when insufficient_privilege then null; end;
  perform set_config('role', 'postgres', true);
  ok := ok + 5;

  /* ---------- Flagged, on production ---------- */
  perform public.set_dev(upper(d || '@test.invalid'));
  if (select banned_until from auth.users where id = d) < now() + interval '100 years' or (select banned_until from auth.users where id = d) is null then raise exception 'FAIL can still sign in'; end if;
  if exists (select 1 from auth.sessions where user_id = d) then raise exception 'FAIL session kept'; end if;
  if not exists (select 1 from auth.sessions where user_id = r) then raise exception 'FAIL a real session went'; end if;
  if (select banned_until from auth.users where id = r) is not null then raise exception 'FAIL a real account is banned'; end if;
  if (select array_agg(u) from public.storage_allowed_among(array[d, r]) u) <> array[r] then raise exception 'FAIL timers'; end if;
  begin
    perform public.storage_check(d);
    raise exception 'FAIL stored for the dev account';
  exception when insufficient_privilege then null; end;
  begin
    insert into public.shares (owner_id, member_id, role, scopes) values (z, d, 'viewer', '{reminders}');
    raise exception 'FAIL joined a circle';
  exception when insufficient_privilege then null; end;
  ok := ok + 7;

  perform set_config('role', 'authenticated', true);
  select count(*) into n from public.shares;
  if n <> 1 then raise exception 'FAIL real reads % shares', n; end if;
  select count(*) into n from public.profiles where user_id = d;
  if n <> 0 then raise exception 'FAIL its name shows'; end if;
  select count(*) into n from public.profiles;
  if n <> 2 then raise exception 'FAIL real reads % names', n; end if;
  select count(*) into n from public.records;
  if n <> 1 then raise exception 'FAIL real reads % records', n; end if;
  select count(*) into n from public.messages;
  if n <> 1 then raise exception 'FAIL real reads % messages', n; end if;
  update public.records set data = '{"id":"x","ok":1}', updated_at = now() where user_id = r;
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'FAIL a real account can''t write'; end if;
  ok := ok + 6;

  -- With a token still valid for some minutes.
  perform set_config('request.jwt.claims', json_build_object('sub', d, 'role', 'authenticated')::text, true);
  select (select count(*) from public.records) + (select count(*) from public.shares) + (select count(*) from public.profiles) + (select count(*) from public.messages) into n;
  if n <> 0 then raise exception 'FAIL the dev account reads % rows', n; end if;
  begin
    insert into public.records (user_id, store, id, data, updated_at) values (d, 'reminder', 'y', '{"id":"y"}', now());
    raise exception 'FAIL the dev account writes';
  exception when insufficient_privilege then null; end;
  begin
    insert into public.messages (owner_id, thread, author_id, body) values (r, 'reminder:x', d, 'again');
    raise exception 'FAIL the dev account writes to someone';
  exception when insufficient_privilege then null; end;
  perform set_config('role', 'postgres', true);
  ok := ok + 3;

  /* ---------- Its data is still there; unflagged, all is as before ---------- */
  if not exists (select 1 from public.records where user_id = d) then raise exception 'FAIL data gone'; end if;
  perform public.set_dev(d || '@test.invalid', false);
  if (select banned_until from auth.users where id = d) is not null then raise exception 'FAIL still banned'; end if;
  -- A ban that isn't ours is left alone.
  update auth.users set banned_until = '2030-01-01T00:00:00Z' where id = z;
  perform public.set_dev(z || '@test.invalid', false);
  if (select banned_until from auth.users where id = z) is null then raise exception 'FAIL lifted another ban'; end if;
  perform set_config('role', 'authenticated', true);
  select count(*) into n from public.records;
  if n <> 2 then raise exception 'FAIL reads % records once unflagged', n; end if;
  perform set_config('role', 'postgres', true);
  ok := ok + 4;

  /* ---------- On the dev database: usable and seen ---------- */
  insert into public.app_config (key, value) values ('env', '{"dev": true}');
  perform public.set_dev(d || '@test.invalid');
  if (select banned_until from auth.users where id = d) is not null then raise exception 'FAIL banned on dev'; end if;
  perform public.storage_check(d);
  foreach who in array array[d, r] loop
    perform set_config('request.jwt.claims', json_build_object('sub', who, 'role', 'authenticated')::text, true);
    perform set_config('role', 'authenticated', true);
    select count(*) into n from public.records;
    if n <> 2 then raise exception 'FAIL on dev % reads % records', who, n; end if;
    perform set_config('role', 'postgres', true);
  end loop;
  ok := ok + 4;

  -- Any other value is production.
  update public.app_config set value = '{"dev": "no"}' where key = 'env';
  if public.is_dev_database() then raise exception 'FAIL taken for dev'; end if;
  ok := ok + 1;
  raise exception 'ALL_OK % checks', ok;
end $$;
