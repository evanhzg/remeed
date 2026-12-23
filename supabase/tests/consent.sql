-- Consent to storing health data online: nothing is stored without it, one person can't answer for
-- another, and withdrawing removes everything of theirs and nothing of anyone else's. Run after
-- 20261230000000_consent.sql, and again after 20261230010000_consent_required.sql (it sees which
-- one it runs on). Nothing is kept: the expected result is the error "ALL_OK …".
do $$
declare
  o uuid := gen_random_uuid();   -- owner
  m uuid := gen_random_uuid();   -- in the owner's circle
  s uuid := gen_random_uuid();   -- never answers
  required boolean;              -- the second migration is there
  t text;
  j jsonb;
  n int;
  msg uuid;
  before text;
  ok int := 0;
  jpeg text := '/9j/' || repeat('A', 40);
  writes text[];                 -- one new row in each table, for the account %1$L
  names text[] := array['records', 'widget_tokens', 'invites', 'sensor_links', 'carelink_links', 'messages', 'thread_follows'];
  i int;
begin
  insert into auth.users (id, email) values (o, o || '@test.invalid'), (m, m || '@test.invalid'), (s, s || '@test.invalid');
  required := not public.storage_allowed(s);
  writes := array[
    'insert into public.records (user_id, store, id, data, updated_at) values (%1$L, ''entry'', ''e1'', ''{"id":"e1","value":90}'', now())',
    'insert into public.widget_tokens (hash, user_id) values (md5(%1$L) || md5(%1$L), %1$L)',
    'insert into public.invites (code_hash, owner_id, role, scopes) values (md5(%1$L) || md5(%1$L), %1$L, ''viewer'', ''{reminders}'')',
    'insert into public.sensor_links (user_id, link_id, provider, region, secret) values (%1$L, gen_random_uuid(), ''libre'', ''eu'', ''x'')',
    'insert into public.carelink_links (user_id, status, access_token) values (%1$L, ''connected'', ''x'')',
    'insert into public.messages (owner_id, thread, author_id, body) values (%1$L, ''reminder:r1'', %1$L, ''hello'')',
    'insert into public.thread_follows (user_id, owner_id, thread) values (%1$L, %1$L, ''item:i1'')'];

  /* ---------- No answer ---------- */
  for i in 1 .. array_length(writes, 1) loop
    begin
      -- As the database owner, like the service role: the rule holds whoever writes.
      execute format(writes[i], s);
      if required then raise exception 'FAIL % stored without an answer', names[i]; end if;
    exception when raise_exception then
      if sqlerrm <> 'consent_required' then raise; end if;
      if not required then raise exception 'FAIL % refused before consent is required', names[i]; end if;
    end;
    ok := ok + 1;
  end loop;

  -- The address of a device isn't health data: stored without an answer, by the person.
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', s, 'role', 'authenticated')::text, true);
  insert into public.push_subscriptions (endpoint, user_id, p256dh, auth) values ('https://web.push.apple.com/' || s, s, 'k', 'a');
  update public.push_subscriptions set tz = 'Europe/Paris' where user_id = s;
  perform set_config('role', 'none', true);
  ok := ok + 1;

  /* ---------- Answering: for oneself only ---------- */
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', o, 'role', 'authenticated')::text, true);
  j := public.consent_state();
  if j->>'given' is not null or (j->>'stored')::boolean then raise exception 'FAIL state before %', j; end if;
  j := public.consent_give(1);
  if j->>'given' <> 'true' or j->>'version' <> '1' then raise exception 'FAIL given %', j; end if;
  perform public.consent_give(1); -- twice is once
  select count(*) into n from public.consents;
  if n <> 1 then raise exception 'FAIL % lines read after one answer', n; end if;
  ok := ok + 3;

  begin
    insert into public.consents (user_id, version, given) values (m, 1, true);
    raise exception 'FAIL consented for someone else';
  exception when insufficient_privilege then ok := ok + 1;
  end;
  begin
    insert into public.consents (user_id, version, given) values (o, 1, true);
    raise exception 'FAIL wrote its own line directly';
  exception when insufficient_privilege then ok := ok + 1;
  end;
  begin
    update public.consents set given = false;
    raise exception 'FAIL changed a line';
  exception when insufficient_privilege then ok := ok + 1;
  end;
  begin
    delete from public.consents;
    raise exception 'FAIL removed a line';
  exception when insufficient_privilege then ok := ok + 1;
  end;
  begin
    perform public.storage_allowed(m);
    raise exception 'FAIL asked about someone else';
  exception when insufficient_privilege then ok := ok + 1;
  end;
  begin
    perform public.consent_give(0);
    raise exception 'FAIL agreed to a text that is too old';
  exception when raise_exception then
    if sqlerrm <> 'old_text' then raise; end if;
    ok := ok + 1;
  end;
  perform set_config('request.jwt.claims', json_build_object('sub', s, 'role', 'authenticated')::text, true);
  select count(*) into n from public.consents;
  if n <> 0 then raise exception 'FAIL reads the answers of others'; end if;
  j := public.consent_state();
  if j->>'given' is not null then raise exception 'FAIL the owner''s answer counts for a stranger'; end if;
  ok := ok + 2;

  -- Signed out: none of it.
  perform set_config('role', 'anon', true);
  perform set_config('request.jwt.claims', '{}', true);
  foreach t in array array['consent_state()', 'consent_give(1)', 'consent_withdraw(1)', 'export_stored()'] loop
    begin
      execute 'select public.' || t;
      raise exception 'FAIL % signed out', t;
    exception when insufficient_privilege then ok := ok + 1;
    end;
  end loop;

  -- Even the service role neither writes nor changes a line.
  perform set_config('role', 'service_role', true);
  begin
    insert into public.consents (user_id, version, given) values (s, 1, true);
    raise exception 'FAIL the service role wrote a line';
  exception when insufficient_privilege then ok := ok + 1;
  end;
  perform set_config('role', 'none', true);
  begin
    update public.consents set given = false where user_id = o;
    raise exception 'FAIL a line was changed';
  exception when insufficient_privilege then ok := ok + 1;
  end;

  /* ---------- Agreed: everything goes through ---------- */
  insert into public.consents (user_id, version, given) values (m, 1, true);
  for i in 1 .. array_length(writes, 1) loop
    execute format(writes[i], o);
    execute format(writes[i], m);
    ok := ok + 1;
  end loop;
  insert into public.push_subscriptions (endpoint, user_id, p256dh, auth) values ('https://web.push.apple.com/' || o, o, 'k', 'a'), ('https://web.push.apple.com/' || m, m, 'k', 'a');
  insert into public.profiles (user_id, name) values (o, 'Owner'), (m, 'Member');
  insert into public.shares (owner_id, member_id, role, scopes) values (o, m, 'editor', '{reminders}'), (m, o, 'viewer', '{reminders}');
  insert into public.messages (owner_id, thread, author_id, body, photo) values (o, 'reminder:r1', m, 'photo', true) returning id into msg;
  insert into public.message_photos (message_id, data, width, height) values (msg, jpeg, 10, 10);
  insert into public.message_marks (message_id, tag, owner_id, state, by_id) values (msg, 'lait', o, 'added', o);
  insert into public.messages (owner_id, thread, author_id, body) values (m, 'reminder:r1', o, 'mine, in the space of m');
  insert into public.push_log (user_id, key) values (o, 'basal:1'), (m, 'basal:1'), (m, 'circle:' || o || ':undone:1'), (o, 'circle:' || m || ':undone:1');
  insert into public.sensor_tries (user_id) values (o), (m);

  -- Who last opened what (20261231000000_share_views.sql), when that table is there.
  if to_regclass('public.share_views') is not null then
    execute format('insert into public.share_views (owner_id, member_id, scope) values (%L, %L, ''reminders'')', o, m);
  end if;

  /* ---------- The copy: complete, without a secret ---------- */
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', o, 'role', 'authenticated')::text, true);
  j := public.export_stored();
  if jsonb_array_length(j->'messages') <> 3 or jsonb_array_length(j->'shares') <> 2 or jsonb_array_length(j->'consents') <> 1
     or jsonb_array_length(j->'push_subscriptions') <> 1 or jsonb_array_length(j->'widgets') <> 1 or jsonb_array_length(j->'invites') <> 1
     or j->'sensor_link'->>'provider' <> 'libre' or j->'carelink_link'->>'status' <> 'connected' or j->'profile'->>'name' <> 'Owner'
     or jsonb_array_length(j->'notifications_sent') <> 2 or jsonb_array_length(j->'message_marks') <> 1 then
    raise exception 'FAIL export %', j;
  end if;
  if j::text ~ '"(secret|link_id|access_token|refresh_token|p256dh|auth|hash|code_hash)"' then raise exception 'FAIL a secret in the export'; end if;
  if public.export_photo(msg)->>'data' <> jpeg then raise exception 'FAIL export photo'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', s, 'role', 'authenticated')::text, true);
  if public.export_photo(msg) is not null then raise exception 'FAIL a stranger exports a photo'; end if;
  ok := ok + 4;

  /* ---------- Withdrawing ---------- */
  perform set_config('role', 'none', true);
  -- What m and s have, apart from what goes with o.
  select string_agg(x, '|' order by x) into before from (
    select 'r' || r::text x from public.records r where user_id in (m, s)
    union all select 'p' || p::text from public.push_subscriptions p where user_id in (m, s)
    union all select 'w' || w::text from public.widget_tokens w where user_id in (m, s)
    union all select 'i' || v::text from public.invites v where owner_id in (m, s)
    union all select 's' || l::text from public.sensor_links l where user_id in (m, s)
    union all select 'c' || l::text from public.carelink_links l where user_id in (m, s)
    union all select 'm' || g::text from public.messages g where owner_id in (m, s) and author_id <> o
    union all select 'f' || f::text from public.thread_follows f where owner_id in (m, s)
    union all select 'h' || h::text from public.shares h where owner_id = m
    union all select 'l' || l::text from public.push_log l where user_id in (m, s) and key not like 'circle:' || o || '%'
    union all select 'n' || p::text from public.profiles p) q;

  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', o, 'role', 'authenticated')::text, true);
  j := public.consent_withdraw(1);
  if j->>'given' <> 'false' or (j->>'stored')::boolean or j->>'withdrawn_at' is null then raise exception 'FAIL withdrawn %', j; end if;
  ok := ok + 1;
  perform set_config('role', 'none', true);
  select string_agg(what, ', ') into t from (
    select 'records' what from public.records where user_id = o
    union all select 'widget_tokens' from public.widget_tokens where user_id = o
    union all select 'invites' from public.invites where owner_id = o
    union all select 'sensor_links' from public.sensor_links where user_id = o
    union all select 'sensor_tries' from public.sensor_tries where user_id = o
    union all select 'carelink_links' from public.carelink_links where user_id = o
    union all select 'messages' from public.messages where o in (owner_id, author_id)
    union all select 'message_photos' from public.message_photos where message_id = msg
    union all select 'message_marks' from public.message_marks where o in (owner_id, by_id)
    union all select 'thread_follows' from public.thread_follows where owner_id = o
    union all select 'shares given' from public.shares where owner_id = o
    union all select 'push_log' from public.push_log where (user_id = o and key not like 'circle:' || m || ':%') or key like '%' || o || '%') q;
  if t is not null then raise exception 'FAIL left after withdrawing: %', t; end if;
  if to_regclass('public.share_views') is not null then
    execute format('select count(*) from public.share_views where owner_id = %L', o) into n;
    if n > 0 then raise exception 'FAIL the visits to a space no longer shared stayed'; end if;
  end if;
  -- The account, its name, its place in m's circle and the proof stay.
  if not exists (select 1 from auth.users where id = o) or not exists (select 1 from public.profiles where user_id = o)
     or not exists (select 1 from public.shares where owner_id = m and member_id = o) then raise exception 'FAIL the account went too'; end if;
  -- In m's circle: their devices are still told of m's reminders, and not twice.
  if not exists (select 1 from public.push_subscriptions where user_id = o) or not exists (select 1 from public.push_log where user_id = o) then
    raise exception 'FAIL a helper lost their notifications';
  end if;
  select string_agg(given::text, ',' order by id) into t from public.consents where user_id = o;
  if t <> 'true,false' then raise exception 'FAIL log %', t; end if;
  select string_agg(x, '|' order by x) into t from (
    select 'r' || r::text x from public.records r where user_id in (m, s)
    union all select 'p' || p::text from public.push_subscriptions p where user_id in (m, s)
    union all select 'w' || w::text from public.widget_tokens w where user_id in (m, s)
    union all select 'i' || v::text from public.invites v where owner_id in (m, s)
    union all select 's' || l::text from public.sensor_links l where user_id in (m, s)
    union all select 'c' || l::text from public.carelink_links l where user_id in (m, s)
    union all select 'm' || g::text from public.messages g where owner_id in (m, s)
    union all select 'f' || f::text from public.thread_follows f where owner_id in (m, s)
    union all select 'h' || h::text from public.shares h where owner_id = m
    union all select 'l' || l::text from public.push_log l where user_id in (m, s)
    union all select 'n' || p::text from public.profiles p) q;
  if t is distinct from before then raise exception 'FAIL something of others changed'; end if;
  ok := ok + 4;

  -- Refused again, in each table, whoever writes and with either migration.
  for i in 1 .. array_length(writes, 1) loop
    begin
      execute format(writes[i], o);
      raise exception 'FAIL % stored after withdrawing', names[i];
    exception when raise_exception then
      if sqlerrm <> 'consent_required' then raise; end if;
      ok := ok + 1;
    end;
  end loop;
  perform set_config('role', 'authenticated', true);
  begin
    -- A device that had not heard of it, sending what it deleted: no trace of that either.
    insert into public.records (user_id, store, id, deleted, updated_at) values (o, 'entry', 'e1', true, now());
    raise exception 'FAIL a deletion stored after withdrawing';
  exception when raise_exception then
    if sqlerrm <> 'consent_required' then raise; end if;
    ok := ok + 1;
  end;
  -- Saying no again changes nothing.
  perform public.consent_withdraw(1);
  select count(*) into n from public.consents;
  if n <> 2 then raise exception 'FAIL % lines after saying no twice', n; end if;

  -- A member without consent for their own data still writes to someone who agreed.
  insert into public.messages (owner_id, thread, author_id, body) values (m, 'reminder:r1', o, 'still here');
  -- And the timer functions are told whom to skip.
  perform set_config('role', 'service_role', true);
  select string_agg(u::text, ',') into t from public.storage_allowed_among(array[o, m]) u;
  if t is distinct from m::text then raise exception 'FAIL allowed among %', t; end if;
  ok := ok + 3;

  -- In nobody's circle, saying no (here without having agreed) takes the addresses too.
  perform set_config('request.jwt.claims', json_build_object('sub', s, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  j := public.consent_withdraw(1);
  if (j->>'stored')::boolean then raise exception 'FAIL still stored %', j; end if;
  perform set_config('role', 'none', true);
  if exists (select 1 from public.push_subscriptions where user_id = s) or exists (select 1 from public.push_log where user_id = s) then
    raise exception 'FAIL the address of a device stayed';
  end if;
  perform set_config('request.jwt.claims', json_build_object('sub', o, 'role', 'authenticated')::text, true);
  ok := ok + 1;

  /* ---------- Agreeing again ---------- */
  perform set_config('role', 'authenticated', true);
  perform public.consent_give(1);
  insert into public.records (user_id, store, id, data, updated_at) values (o, 'entry', 'e1', '{"id":"e1"}', now());
  update public.records set data = null, deleted = true, updated_at = now() where user_id = o and id = 'e1';
  ok := ok + 1;

  /* ---------- Deleting the account: photos and proof included ---------- */
  perform set_config('role', 'none', true);
  insert into public.messages (owner_id, thread, author_id, body, photo) values (o, 'reminder:r1', o, '', true) returning id into msg;
  insert into public.message_photos (message_id, data, width, height) values (msg, jpeg, 10, 10);
  insert into public.push_log (user_id, key) values (m, 'circle:' || o || ':undone:2');
  delete from auth.users where id = o;
  perform public.forget_traces(o); -- what the account function does next
  for t in select c.table_name || '.' || c.column_name from information_schema.columns c join information_schema.tables b using (table_schema, table_name)
           where c.table_schema = 'public' and b.table_type = 'BASE TABLE' and (c.data_type = 'uuid' or c.column_name = 'key') loop
    execute format('select count(*) from public.%I where %I::text like %L', split_part(t, '.', 1), split_part(t, '.', 2), '%' || o || '%') into n;
    if n > 0 then raise exception 'FAIL % rows left in % after deleting the account', n, t; end if;
  end loop;
  if exists (select 1 from public.message_photos where message_id = msg) then raise exception 'FAIL the photo stayed'; end if;
  ok := ok + 2;

  raise exception 'ALL_OK % checks (% an answer)', ok, case when required then 'with' else 'before requiring' end;
end;
$$;
