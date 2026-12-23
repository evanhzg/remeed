-- Sharing circle: access rules. Run after 20261217000000_circle.sql (SQL editor
-- or the Management API's database/query). Everything runs in one block that
-- ends with an exception, so nothing it creates is kept: the expected result is
-- the error "ALL_OK …". Any other error names the failed check.
do $$
declare
  o uuid := gen_random_uuid();   -- owner
  m uuid := gen_random_uuid();   -- editor: reminders, stock
  v uuid := gen_random_uuid();   -- viewer: diabetes, reminders
  x uuid := gen_random_uuid();   -- stranger
  o2 uuid := gen_random_uuid();  -- another owner, who shares with m too
  n int;
  t text;
  j jsonb;
  ts timestamptz;
  msg uuid;
  ok int := 0;
  hash_ok text := repeat('a', 64);
  hash_old text := repeat('b', 64);
  hash_used text := repeat('c', 64);
begin
  /* ---------- Setup (as the database owner) ---------- */
  insert into auth.users (id, email) values
    (o, o || '@test.invalid'), (m, m || '@test.invalid'), (v, v || '@test.invalid'), (x, x || '@test.invalid'), (o2, o2 || '@test.invalid');
  -- They agreed to be stored online (supabase/tests/consent.sql checks what happens without).
  insert into public.consents (user_id, version, given) select id, 1, true from auth.users where email like '%@test.invalid';
  insert into public.records (user_id, store, id, data, updated_at) values
    (o, 'entry', 'e1', '{"id":"e1","kind":"glucose","value":90}', now()),
    (o, 'cgm', 'c1', '{"id":"c1","value":95}', now()),
    (o, 'food', 'f1', '{"id":"f1"}', now()),
    (o, 'settings', 'diabetes', '{"unit":"mg/dL"}', now()),
    (o, 'settings', 'carelink', '{"pump":"x"}', now()),
    (o, 'settings', 'bolus', '{"ratio":10}', now()),
    (o, 'settings', 'reminders-dismissed', '{"list":[]}', now()),
    (o, 'reminder', 'r1', '{"id":"r1","title":"Dentist"}', now()),
    (o, 'item', 'i1', '{"id":"i1","name":"Strips","qty":5}', now()),
    (o, 'move', 'mv1', '{"id":"mv1","itemId":"i1"}', now()),
    (o, 'list', 'l1', '{"id":"l1","name":"Courses"}', now()),
    (o2, 'reminder', 'r2', '{"id":"r2","title":"Other"}', now());
  insert into public.shares (owner_id, member_id, role, scopes) values
    (o, m, 'editor', '{reminders,stock}'),
    (o, v, 'viewer', '{diabetes,reminders}'),
    (o2, m, 'viewer', '{lists}');
  insert into public.profiles (user_id, name) values (o, 'Owner'), (m, 'Member'), (v, 'Viewer'), (x, 'Stranger'), (o2, 'Other owner');

  /* ---------- Records: members read what their scopes cover ---------- */
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', m, 'role', 'authenticated')::text, true);
  select string_agg(store || '/' || id, ',' order by store, id) into t from public.records where user_id = o;
  if t is distinct from 'item/i1,move/mv1,reminder/r1' then raise exception 'FAIL editor reads %', t; end if;
  select count(*) into n from public.records where user_id = o2;
  if n <> 0 then raise exception 'FAIL cross-owner: lists scope shows % rows of another owner', n; end if;
  ok := ok + 2;

  perform set_config('request.jwt.claims', json_build_object('sub', v, 'role', 'authenticated')::text, true);
  select string_agg(store || '/' || id, ',' order by store, id) into t from public.records where user_id = o;
  if t is distinct from 'cgm/c1,entry/e1,food/f1,reminder/r1,settings/carelink,settings/diabetes' then raise exception 'FAIL viewer reads %', t; end if;
  ok := ok + 1;

  perform set_config('request.jwt.claims', json_build_object('sub', x, 'role', 'authenticated')::text, true);
  select count(*) into n from public.records;
  if n <> 0 then raise exception 'FAIL stranger reads % rows', n; end if;
  ok := ok + 1;

  /* ---------- Records: editors write only allowed stores, as the owner ---------- */
  perform set_config('request.jwt.claims', json_build_object('sub', m, 'role', 'authenticated')::text, true);
  insert into public.records (user_id, store, id, data, updated_at) values (o, 'reminder', 'r9', '{"id":"r9","title":"Added by m"}', '2099-01-01');
  select updated_at into ts from public.records where user_id = o and store = 'reminder' and id = 'r9';
  if ts is null or ts > now() + interval '1 minute' then raise exception 'FAIL member write keeps its own date %', ts; end if;
  ok := ok + 1;

  begin
    insert into public.records (user_id, store, id, data, updated_at) values (o, 'entry', 'e9', '{"id":"e9"}', now());
    raise exception 'FAIL editor wrote an entry';
  exception when insufficient_privilege then ok := ok + 1;
  end;
  begin
    insert into public.records (user_id, store, id, data, updated_at) values (o2, 'reminder', 'r8', '{"id":"r8"}', now());
    raise exception 'FAIL editor wrote to another owner';
  exception when insufficient_privilege then ok := ok + 1;
  end;
  begin
    insert into public.records (store, id, data, updated_at) values ('reminder', 'r7', '{"id":"r7"}', now());
    -- Without user_id the row is the member's own: allowed by the owner policy, and not in o's space.
    select count(*) into n from public.records where user_id = o and id = 'r7';
    if n <> 0 then raise exception 'FAIL default user_id landed in the owner space'; end if;
    ok := ok + 1;
  end;
  begin
    insert into public.records (user_id, store, id, data, updated_at) values (o, 'reminder', 'r6', '{"id":"other"}', now());
    raise exception 'FAIL editor wrote a record whose data id differs';
  exception when insufficient_privilege then ok := ok + 1;
  end;
  begin
    insert into public.records (user_id, store, id, data, updated_at) values (o, 'settings', 'diabetes', '{"unit":"mmol/L"}', now())
    on conflict (user_id, store, id) do update set data = excluded.data;
    raise exception 'FAIL editor overwrote settings';
  exception when insufficient_privilege then ok := ok + 1;
  end;

  update public.records set data = '{"id":"i1","name":"Strips","qty":4}', updated_at = '2000-01-01' where user_id = o and store = 'item' and id = 'i1';
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'FAIL editor could not update an item (old client date must not make it stale)'; end if;
  -- A tombstone is fine (not on an item or a move, since 20270101000000_household_stock.sql).
  update public.records set data = null, deleted = true where user_id = o and store = 'reminder' and id = 'r9';
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'FAIL editor could not tombstone a reminder'; end if;
  -- The key can't be moved to another store (the trigger pins it).
  update public.records set store = 'entry' where user_id = o and store = 'item' and id = 'i1';
  update public.records set data = '{"id":"e1","value":40}' where user_id = o and store = 'entry';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL editor updated entries'; end if;
  ok := ok + 4;
  begin
    delete from public.records where user_id = o and id = 'r1';
    raise exception 'FAIL editor deleted a row';
  exception when insufficient_privilege then ok := ok + 1;
  end;

  /* ---------- Viewer can't write ---------- */
  perform set_config('request.jwt.claims', json_build_object('sub', v, 'role', 'authenticated')::text, true);
  begin
    insert into public.records (user_id, store, id, data, updated_at) values (o, 'reminder', 'r5', '{"id":"r5"}', now());
    raise exception 'FAIL viewer inserted';
  exception when insufficient_privilege then ok := ok + 1;
  end;
  update public.records set data = '{"id":"r1","title":"Changed"}' where user_id = o and store = 'reminder' and id = 'r1';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL viewer updated a reminder'; end if;
  ok := ok + 1;

  /* ---------- Shares ---------- */
  perform set_config('request.jwt.claims', json_build_object('sub', m, 'role', 'authenticated')::text, true);
  select count(*) into n from public.shares;
  if n <> 2 then raise exception 'FAIL member sees % shares (own two only)', n; end if;
  begin
    update public.shares set scopes = '{diabetes,reminders,stock,lists}' where owner_id = o and member_id = m;
    raise exception 'FAIL member widened its scopes';
  exception when insufficient_privilege then ok := ok + 1;
  end;
  begin
    update public.shares set role = 'editor' where owner_id = o2 and member_id = m;
    raise exception 'FAIL member made itself editor';
  exception when insufficient_privilege then ok := ok + 1;
  end;
  begin
    update public.shares set member_id = x where owner_id = o and member_id = m;
    raise exception 'FAIL member moved its share';
  exception when insufficient_privilege then ok := ok + 1;
  end;
  begin
    insert into public.shares (owner_id, member_id, role, scopes) values (o2, m, 'editor', '{reminders}');
    raise exception 'FAIL member created a share';
  exception when insufficient_privilege then ok := ok + 1;
  end;
  update public.shares set notify = '{stock,diabetes,reminders}' where owner_id = o and member_id = m;
  select array_to_string(notify, ',') into t from public.shares where owner_id = o and member_id = m;
  if t <> 'reminders,stock' then raise exception 'FAIL notify not limited to scopes: %', t; end if;
  -- Viewer's share is invisible to the member.
  update public.shares set notify = '{diabetes}' where member_id = v;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL member changed someone else''s share'; end if;
  ok := ok + 3;

  perform set_config('request.jwt.claims', json_build_object('sub', x, 'role', 'authenticated')::text, true);
  select count(*) into n from public.shares;
  if n <> 0 then raise exception 'FAIL stranger sees shares'; end if;
  delete from public.shares;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL stranger deleted shares'; end if;
  ok := ok + 2;

  perform set_config('request.jwt.claims', json_build_object('sub', o, 'role', 'authenticated')::text, true);
  select count(*) into n from public.shares;
  if n <> 2 then raise exception 'FAIL owner sees % shares', n; end if;
  update public.shares set scopes = '{reminders}', notify = '{reminders,stock,lists}' where member_id = m;
  select array_to_string(scopes, ',') || '|' || array_to_string(notify, ',') into t from public.shares where owner_id = o and member_id = m;
  if t <> 'reminders|reminders' then raise exception 'FAIL owner narrowing scopes / setting notify: %', t; end if;
  begin
    update public.shares set scopes = '{reminders,secrets}' where member_id = m;
    raise exception 'FAIL unknown scope accepted';
  exception when check_violation then ok := ok + 1;
  end;
  ok := ok + 2;

  /* ---------- Profiles ---------- */
  perform set_config('request.jwt.claims', json_build_object('sub', m, 'role', 'authenticated')::text, true);
  select string_agg(name, ',' order by name) into t from public.profiles;
  if t <> 'Member,Other owner,Owner,Viewer' then raise exception 'FAIL member reads profiles %', t; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', x, 'role', 'authenticated')::text, true);
  select string_agg(name, ',') into t from public.profiles;
  if t <> 'Stranger' then raise exception 'FAIL stranger reads profiles %', t; end if;
  update public.profiles set name = 'Hacked' where user_id = o;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL stranger renamed the owner'; end if;
  begin
    insert into public.profiles (user_id, name) values (o, 'Fake');
    raise exception 'FAIL stranger created a profile for the owner';
  exception when insufficient_privilege or unique_violation then ok := ok + 1;
  end;
  ok := ok + 3;

  /* ---------- Invites ---------- */
  perform set_config('request.jwt.claims', json_build_object('sub', o, 'role', 'authenticated')::text, true);
  insert into public.invites (code_hash, owner_id, role, scopes) values (hash_ok, o, 'viewer', '{stock}');
  begin
    insert into public.invites (code_hash, owner_id, role, scopes, used_by) values (repeat('d', 64), o, 'viewer', '{stock}', x);
    raise exception 'FAIL owner set used_by';
  exception when insufficient_privilege then ok := ok + 1;
  end;
  begin
    insert into public.invites (code_hash, owner_id, role, scopes, expires_at) values (repeat('e', 64), o, 'viewer', '{stock}', now() + interval '30 days');
    raise exception 'FAIL owner set expires_at';
  exception when insufficient_privilege then ok := ok + 1;
  end;
  perform set_config('request.jwt.claims', json_build_object('sub', m, 'role', 'authenticated')::text, true);
  begin
    insert into public.invites (code_hash, owner_id, role, scopes) values (repeat('f', 64), o, 'editor', '{diabetes}');
    raise exception 'FAIL member created an invite for the owner';
  exception when insufficient_privilege then ok := ok + 1;
  end;
  select count(*) into n from public.invites;
  if n <> 0 then raise exception 'FAIL member reads invites'; end if;
  begin
    perform public.claim_invite(hash_ok, m);
    raise exception 'FAIL a user called claim_invite';
  exception when insufficient_privilege then ok := ok + 1;
  end;
  ok := ok + 1;

  -- As the circle function (service role): expired, used, own and valid codes.
  perform set_config('role', 'postgres', true);
  insert into public.invites (code_hash, owner_id, role, scopes, expires_at) values (hash_old, o, 'editor', '{diabetes}', now() - interval '1 minute');
  insert into public.invites (code_hash, owner_id, role, scopes, used_at) values (hash_used, o, 'editor', '{diabetes}', now());
  if public.claim_invite(hash_old, x) is not null then raise exception 'FAIL expired invite accepted'; end if;
  if public.claim_invite(hash_used, x) is not null then raise exception 'FAIL used invite accepted'; end if;
  if public.claim_invite(hash_ok, o) is not null then raise exception 'FAIL owner accepted own invite'; end if;
  if public.claim_invite(repeat('9', 64), x) is not null then raise exception 'FAIL unknown code accepted'; end if;
  j := public.claim_invite(hash_ok, x);
  if j is null or j->>'role' <> 'viewer' then raise exception 'FAIL valid invite refused: %', j; end if;
  if public.claim_invite(hash_ok, v) is not null then raise exception 'FAIL invite accepted twice'; end if;
  select count(*) into n from public.shares where owner_id = o and member_id = x and scopes = '{stock}';
  if n <> 1 then raise exception 'FAIL accepted invite made no share'; end if;
  delete from public.shares where owner_id = o and member_id = x;
  ok := ok + 7;

  /* ---------- Messages and follows ---------- */
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', m, 'role', 'authenticated')::text, true);
  -- m now has reminders only (narrowed above).
  insert into public.messages (owner_id, thread, author_id, body) values (o, 'reminder:r1', m, 'I can drive you') returning id into msg;
  begin
    insert into public.messages (owner_id, thread, author_id, body) values (o, 'item:i1', m, 'no stock scope');
    raise exception 'FAIL message outside scope';
  exception when insufficient_privilege then ok := ok + 1;
  end;
  begin
    insert into public.messages (owner_id, thread, author_id, body) values (o, 'reminder:r1', o, 'impersonation');
    raise exception 'FAIL message as someone else';
  exception when insufficient_privilege then ok := ok + 1;
  end;
  begin
    insert into public.messages (owner_id, thread, author_id, body) values (o, 'reminder:r1', m, repeat('x', 2001));
    raise exception 'FAIL long message';
  exception when check_violation then ok := ok + 1;
  end;
  update public.messages set remind_at = now() + interval '1 hour' where id = msg;
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'FAIL author could not set a reminder'; end if;
  -- The words too, since 20261228000000_chat_edit_pin.sql (chat_edit_pin.sql checks who may).
  update public.messages set body = 'I can drive you there' where id = msg;
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'FAIL author could not edit'; end if;
  ok := ok + 1;
  insert into public.thread_follows (owner_id, thread) values (o, 'reminder:r1');
  begin
    insert into public.thread_follows (owner_id, thread) values (o, 'item:i1');
    raise exception 'FAIL followed a thread outside scope';
  exception when insufficient_privilege then ok := ok + 1;
  end;
  ok := ok + 1;

  perform set_config('request.jwt.claims', json_build_object('sub', v, 'role', 'authenticated')::text, true);
  select count(*) into n from public.messages where id = msg;
  if n <> 1 then raise exception 'FAIL viewer with reminders scope cannot read the thread'; end if;
  insert into public.messages (owner_id, thread, author_id, body) values (o, 'reminder:r1', v, 'viewers can talk');
  update public.messages set remind_at = now() where id = msg;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL viewer set a reminder on someone else''s message'; end if;
  delete from public.messages where id = msg;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL viewer deleted someone else''s message'; end if;
  select count(*) into n from public.thread_follows;
  if n <> 0 then raise exception 'FAIL viewer reads others'' follows'; end if;
  ok := ok + 4;

  perform set_config('request.jwt.claims', json_build_object('sub', x, 'role', 'authenticated')::text, true);
  select count(*) into n from public.messages;
  if n <> 0 then raise exception 'FAIL stranger reads messages'; end if;
  begin
    insert into public.messages (owner_id, thread, author_id, body) values (o, 'reminder:r1', x, 'hi');
    raise exception 'FAIL stranger wrote a message';
  exception when insufficient_privilege then ok := ok + 1;
  end;
  ok := ok + 1;

  perform set_config('request.jwt.claims', json_build_object('sub', o, 'role', 'authenticated')::text, true);
  select count(*) into n from public.messages where owner_id = o;
  if n <> 2 then raise exception 'FAIL owner reads % messages', n; end if;
  ok := ok + 1;

  /* ---------- Revoked share ---------- */
  delete from public.shares where member_id = m;
  perform set_config('request.jwt.claims', json_build_object('sub', m, 'role', 'authenticated')::text, true);
  select count(*) into n from public.records where user_id = o;
  if n <> 0 then raise exception 'FAIL revoked member reads % records', n; end if;
  select count(*) into n from public.messages where owner_id = o;
  if n <> 0 then raise exception 'FAIL revoked member reads messages'; end if;
  begin
    insert into public.records (user_id, store, id, data, updated_at) values (o, 'reminder', 'r4', '{"id":"r4"}', now());
    raise exception 'FAIL revoked member wrote';
  exception when insufficient_privilege then ok := ok + 1;
  end;
  select count(*) into n from public.profiles where user_id = v;
  if n <> 0 then raise exception 'FAIL revoked member still reads the circle''s names'; end if;
  -- Its own message can still be deleted (author), but no longer reminded.
  update public.messages set remind_at = null where id = msg;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL revoked member updated a message'; end if;
  ok := ok + 4;

  /* ---------- Member leaves; owner rules unchanged ---------- */
  perform set_config('request.jwt.claims', json_build_object('sub', v, 'role', 'authenticated')::text, true);
  delete from public.shares where owner_id = o;
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'FAIL member could not leave'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', o, 'role', 'authenticated')::text, true);
  update public.records set data = '{"id":"r1","title":"Old"}', updated_at = '2000-01-01' where store = 'reminder' and id = 'r1';
  select data->>'title' into t from public.records where user_id = o and store = 'reminder' and id = 'r1';
  if t <> 'Dentist' then raise exception 'FAIL owner stale write applied'; end if;
  select count(*) into n from public.records where user_id = o;
  if n <> 12 then raise exception 'FAIL owner reads % own rows', n; end if;
  ok := ok + 3;

  -- The lists guard (20261216030001) still holds: an app without the client header can't delete lists.
  update public.records set data = null, deleted = true, updated_at = now() + interval '1 second' where user_id = o and store = 'list' and id = 'l1';
  select count(*) into n from public.records where user_id = o and store = 'list' and not deleted;
  if n <> 1 then raise exception 'FAIL lists guard lost: an old app deleted a list'; end if;
  perform set_config('request.headers', '{"x-remeed-client":"2"}', true);
  update public.records set data = null, deleted = true, updated_at = now() + interval '2 seconds' where user_id = o and store = 'list' and id = 'l1';
  select count(*) into n from public.records where user_id = o and store = 'list' and not deleted;
  if n <> 0 then raise exception 'FAIL a current app could not delete a list'; end if;
  ok := ok + 2;

  /* ---------- Anonymous ---------- */
  perform set_config('role', 'anon', true);
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  foreach t in array array['records', 'shares', 'profiles', 'invites', 'messages', 'thread_follows', 'invite_attempts'] loop
    begin
      execute format('select count(*) from public.%I', t) into n;
      raise exception 'FAIL anon reads %', t;
    exception when insufficient_privilege then ok := ok + 1;
    end;
  end loop;

  raise exception 'ALL_OK % checks', ok;
end;
$$;
