-- A shared household stock: private items, quantity changes, who made a move, and the owner's
-- phone sending its items. Run after 20270101000000_household_stock.sql, like circle.sql:
-- everything is rolled back, and the expected result is the error "ALL_OK …".
do $$
declare
  o uuid := gen_random_uuid();   -- host
  m uuid := gen_random_uuid();   -- editor: stock, lists
  v uuid := gen_random_uuid();   -- viewer: stock
  r uuid := gen_random_uuid();   -- editor of reminders only
  x uuid := gen_random_uuid();   -- stranger
  u uuid;
  n int;
  t text;
  j jsonb;
  ts timestamptz;
  ms bigint;
  msg uuid;
  w text[];
  ok int := 0;
begin
  /* ---------- Setup (as the database owner) ---------- */
  insert into auth.users (id, email) values
    (o, o || '@test.invalid'), (m, m || '@test.invalid'), (v, v || '@test.invalid'), (r, r || '@test.invalid'), (x, x || '@test.invalid');
  -- They agreed to be stored online (supabase/tests/consent.sql checks what happens without).
  insert into public.consents (user_id, version, given) select id, 1, true from auth.users where email like '%@test.invalid';
  insert into public.records (user_id, store, id, data, updated_at) values
    (o, 'item', 'i1', '{"id":"i1","name":"Strips","qty":10,"minQty":2}', now() - interval '1 hour'),
    (o, 'item', 'i2', '{"id":"i2","name":"Mine alone","qty":5,"private":true}', now() - interval '1 hour'),
    (o, 'item', 'i3', '{"id":"i3","name":"Shared again","qty":5,"private":false}', now() - interval '1 hour'),
    (o, 'move', 'mv1', '{"id":"mv1","itemId":"i1","delta":-1,"reason":"use","at":1}', now() - interval '1 hour'),
    (o, 'move', 'mv2', '{"id":"mv2","itemId":"i2","delta":-1,"reason":"use","at":1}', now() - interval '1 hour'),
    (o, 'list', 'l1', '{"id":"l1","name":"Pharmacy","kind":"pharmacy"}', now() - interval '1 hour');
  insert into public.shares (owner_id, member_id, role, scopes) values
    (o, m, 'editor', '{stock,lists}'), (o, v, 'viewer', '{stock}'), (o, r, 'editor', '{reminders}');
  insert into public.messages (owner_id, thread, author_id, body) values (o, 'item:i1', o, 'shared'), (o, 'item:i2', o, 'private');

  /* ---------- A private item, its moves and its discussion ---------- */
  perform set_config('role', 'authenticated', true);
  foreach u in array array[m, v] loop
    perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
    select string_agg(store || '/' || id, ',' order by store, id) into t from public.records where user_id = o and store in ('item', 'move');
    if t is distinct from 'item/i1,item/i3,move/mv1' then raise exception 'FAIL member reads %', t; end if;
    select string_agg(body, ',') into t from public.messages where owner_id = o;
    if t is distinct from 'shared' then raise exception 'FAIL member reads messages %', t; end if;
    begin
      insert into public.messages (owner_id, thread, author_id, body) values (o, 'item:i2', u, 'hello');
      raise exception 'FAIL member wrote in a private item''s discussion';
    exception when insufficient_privilege then ok := ok + 1;
    end;
    begin
      insert into public.thread_follows (owner_id, thread) values (o, 'item:i2');
      raise exception 'FAIL member follows a private item''s discussion';
    exception when insufficient_privilege then ok := ok + 1;
    end;
    ok := ok + 2;
  end loop;

  perform set_config('request.jwt.claims', json_build_object('sub', m, 'role', 'authenticated')::text, true);
  begin
    perform public.stock_change(o, 'i2', 1, '{"id":"p1","reason":"restock"}');
    raise exception 'FAIL editor changed a private item';
  exception when no_data_found then ok := ok + 1;
  end;
  begin
    perform public.stock_edit(o, 'i2', '{"minQty":1}');
    raise exception 'FAIL editor edited a private item';
  exception when no_data_found then ok := ok + 1;
  end;
  update public.records set data = '{"id":"i2","qty":0}' where user_id = o and store = 'item' and id = 'i2';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL editor updated a private item'; end if;
  begin
    insert into public.records (user_id, store, id, data, updated_at) values (o, 'move', 'p2', '{"id":"p2","itemId":"i2","delta":1}', now());
    raise exception 'FAIL editor added a move to a private item';
  exception when insufficient_privilege then ok := ok + 1;
  end;
  begin
    insert into public.records (user_id, store, id, data, updated_at) values (o, 'item', 'i2', '{"id":"i2","qty":0}', now())
    on conflict (user_id, store, id) do update set data = excluded.data;
    raise exception 'FAIL editor replaced a private item';
  exception when insufficient_privilege then ok := ok + 1;
  end;
  -- A member can't hide the host's item from the others either.
  begin
    update public.records set data = data || '{"private":true}' where user_id = o and store = 'item' and id = 'i1';
    raise exception 'FAIL editor made an item private';
  exception when insufficient_privilege then ok := ok + 1;
  end;
  ok := ok + 1;

  /* ---------- Quantity changes ---------- */
  j := public.stock_change(o, 'i1', 5, '{"id":"c1","reason":"restock","boxes":1,"at":5,"by":"someone else"}');
  if (j->>'applied')::boolean is not true or j->'item'->>'qty' <> '15' or j->'item'->>'name' <> 'Strips' then raise exception 'FAIL first change %', j; end if;
  -- The host's other device, or another member, at the same moment: counted from the new quantity.
  j := public.stock_change(o, 'i1', -2, '{"id":"c2","reason":"use"}');
  if j->'item'->>'qty' <> '13' then raise exception 'FAIL two changes, one lost: %', j; end if;
  -- Sent twice (the answer was lost on the way): counted once.
  j := public.stock_change(o, 'i1', -2, '{"id":"c2","reason":"use"}');
  if (j->>'applied')::boolean or j->'item'->>'qty' <> '13' then raise exception 'FAIL the same move counted twice: %', j; end if;
  ok := ok + 3;

  -- Who and when: the server's word, whatever was sent.
  select data into j from public.records where user_id = o and store = 'move' and id = 'c1';
  ms := (j->>'at')::bigint;
  if j->>'by' <> m::text then raise exception 'FAIL author is %', j->>'by'; end if;
  if ms < extract(epoch from now() - interval '1 minute') * 1000 then raise exception 'FAIL member chose the time %', ms; end if;
  if j->>'delta' <> '5' or j->>'boxes' <> '1' or j->>'itemId' <> 'i1' then raise exception 'FAIL move %', j; end if;
  insert into public.records (user_id, store, id, data, updated_at) values (o, 'move', 'f1', jsonb_build_object('id', 'f1', 'itemId', 'i1', 'delta', 1, 'reason', 'restock', 'at', 1, 'by', o), now());
  select data->>'by' into t from public.records where user_id = o and id = 'f1';
  if t is distinct from m::text then raise exception 'FAIL forged author kept: %', t; end if;
  -- A move already there can't be rewritten or removed by a member, theirs or not.
  update public.records set data = data || '{"delta":-9}' where user_id = o and store = 'move';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL member rewrote % moves', n; end if;
  update public.records set data = null, deleted = true where user_id = o and store = 'move';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL member removed % moves', n; end if;
  ok := ok + 6;

  -- Below zero: stops at 0, and the move says what was missing.
  j := public.stock_change(o, 'i1', -20, '{"id":"c3","reason":"use"}');
  if j->'item'->>'qty' <> '0' then raise exception 'FAIL below zero: %', j; end if;
  select data->>'short' into t from public.records where user_id = o and store = 'move' and id = 'c3';
  if t is distinct from '7' then raise exception 'FAIL short is %', t; end if;
  j := public.stock_change(o, 'i1', 2.5, '{"id":"c4","reason":"correct"}');
  if (j->'item'->>'qty')::numeric <> 2.5 then raise exception 'FAIL decimals: %', j; end if;
  -- One reminder occurrence takes its dose once.
  perform public.stock_change(o, 'i1', -1, '{"id":"d1","reason":"use","reminderId":"r1","occurrence":"2026-12-23 08:00"}');
  j := public.stock_change(o, 'i1', -1, '{"id":"d2","reason":"use","reminderId":"r1","occurrence":"2026-12-23 08:00"}');
  if (j->>'applied')::boolean or (j->'item'->>'qty')::numeric <> 1.5 then raise exception 'FAIL dose counted twice: %', j; end if;
  ok := ok + 4;

  foreach j in array array['{"id":"b1","reason":"change"}', '{"id":"b 1","reason":"use"}', '{"reason":"use"}', '{"id":"b1"}']::jsonb[] loop
    begin
      perform public.stock_change(o, 'i1', 1, j);
      raise exception 'FAIL accepted move %', j;
    exception when invalid_parameter_value then ok := ok + 1;
    end;
  end loop;
  foreach t in array array['0', 'NaN', '1000000', null] loop
    begin
      perform public.stock_change(o, 'i1', t::numeric, '{"id":"b2","reason":"use"}');
      raise exception 'FAIL accepted delta %', t;
    exception when invalid_parameter_value then ok := ok + 1;
    end;
  end loop;

  /* ---------- The rest an editor can do ---------- */
  j := public.stock_edit(o, 'i1', '{"minQty":4}');
  if j->>'minQty' <> '4' or (j->>'qty')::numeric <> 1.5 then raise exception 'FAIL threshold: %', j; end if;
  foreach j in array array['{}', '{"qty":99}', '{"private":true}', '{"minQty":-1}', '{"minQty":"4"}', '[]']::jsonb[] loop
    begin
      perform public.stock_edit(o, 'i1', j);
      raise exception 'FAIL accepted edit %', j;
    exception when invalid_parameter_value then ok := ok + 1;
    end;
  end loop;
  insert into public.records (user_id, store, id, data, updated_at) values (o, 'item', 'i4', '{"id":"i4","name":"Added","qty":1}', now());
  begin
    insert into public.records (user_id, store, id, data, updated_at) values (o, 'item', 'i5', '{"id":"i5","private":true}', now());
    raise exception 'FAIL member added a private item';
  exception when insufficient_privilege then ok := ok + 1;
  end;
  begin
    update public.records set data = null, deleted = true where user_id = o and store = 'item' and id = 'i4';
    raise exception 'FAIL member deleted an item';
  exception when insufficient_privilege then ok := ok + 1;
  end;
  -- As the app sends a new move: an upsert, though a member may not update one.
  insert into public.records (user_id, store, id, data, updated_at) values (o, 'move', 'a4', '{"id":"a4","itemId":"i4","delta":1,"reason":"restock"}', now())
  on conflict (user_id, store, id) do update set data = excluded.data;
  begin
    insert into public.records (user_id, store, id, data, updated_at) values (o, 'move', 'a4', '{"id":"a4","itemId":"i4","delta":9}', now())
    on conflict (user_id, store, id) do update set data = excluded.data;
    raise exception 'FAIL member replaced a move';
  exception when insufficient_privilege then ok := ok + 1;
  end;
  insert into public.records (user_id, store, id, data, updated_at) values (o, 'listItem', 'e1', '{"id":"e1","listId":"l1","itemId":"i1","text":"Strips"}', now());
  begin
    perform public.stock_push('[{"id":"i1","data":{"id":"i1","qty":0},"updated_at":"2099-01-01"}]');
    -- It only reaches the caller's own space.
    if (select (data->>'qty')::numeric from public.records where user_id = o and store = 'item' and id = 'i1') <> 1.5 then raise exception 'FAIL stock_push reached the host'; end if;
    ok := ok + 1;
  end;
  ok := ok + 3;

  /* ---------- Viewer, someone without stock, stranger ---------- */
  foreach u in array array[v, r, x] loop
    perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
    begin
      perform public.stock_change(o, 'i1', 1, '{"id":"z1","reason":"restock"}');
      raise exception 'FAIL % changed the stock', u;
    exception when no_data_found then ok := ok + 1;
    end;
    begin
      perform public.stock_edit(o, 'i1', '{"minQty":0}');
      raise exception 'FAIL % edited the stock', u;
    exception when no_data_found then ok := ok + 1;
    end;
    begin
      insert into public.records (user_id, store, id, data, updated_at) values (o, 'move', 'z2', '{"id":"z2","itemId":"i1","delta":1}', now());
      raise exception 'FAIL % added a move', u;
    exception when insufficient_privilege then ok := ok + 1;
    end;
  end loop;
  select count(*) into n from public.records where user_id = o;
  if n <> 0 then raise exception 'FAIL stranger reads % rows', n; end if;
  ok := ok + 1;

  /* ---------- The host ---------- */
  perform set_config('request.jwt.claims', json_build_object('sub', o, 'role', 'authenticated')::text, true);
  select count(*) into n from public.records where user_id = o and store = 'item';
  if n <> 4 then raise exception 'FAIL host reads % items', n; end if;
  select count(*) into n from public.messages where owner_id = o;
  if n <> 2 then raise exception 'FAIL host reads % messages', n; end if;
  insert into public.messages (owner_id, thread, author_id, body) values (o, 'item:i2', o, 'note to self');
  -- The host can't make a move look like someone else's, nor take a name off one.
  insert into public.records (user_id, store, id, data, updated_at) values (o, 'move', 'h1', jsonb_build_object('id', 'h1', 'itemId', 'i1', 'by', m), now());
  update public.records set data = data - 'by' || '{"note":"x"}', updated_at = clock_timestamp() + interval '1 second' where user_id = o and store = 'move' and id = 'c1';
  update public.records set data = data || jsonb_build_object('by', m), updated_at = clock_timestamp() + interval '1 second' where user_id = o and store = 'move' and id = 'mv1';
  select string_agg(id || '=' || coalesce(data->>'by', '-'), ',' order by id) into t from public.records where user_id = o and store = 'move' and id in ('c1', 'h1', 'mv1');
  if t <> 'c1=' || m || ',h1=-,mv1=-' then raise exception 'FAIL authors after the host''s writes: %', t; end if;
  ok := ok + 6;

  -- Its phone sends an item with the version it last saw.
  select updated_at into ts from public.records where user_id = o and store = 'item' and id = 'i1';
  w := public.stock_push(jsonb_build_array(
    jsonb_build_object('id', 'i1', 'data', '{"id":"i1","name":"Strips","qty":9}'::jsonb, 'updated_at', clock_timestamp() + interval '1 second', 'base', ts - interval '1 minute'),
    jsonb_build_object('id', 'i4', 'data', '{"id":"i4","qty":7}'::jsonb, 'updated_at', clock_timestamp() + interval '1 second', 'base', null),
    jsonb_build_object('id', 'i9', 'data', '{"id":"i9","qty":3}'::jsonb, 'updated_at', clock_timestamp(), 'base', null)));
  if w <> '{i9}' then raise exception 'FAIL an item changed since was overwritten: %', w; end if;
  if (select (data->>'qty')::numeric from public.records where user_id = o and store = 'item' and id = 'i1') <> 1.5 then raise exception 'FAIL a member''s change was lost'; end if;
  w := public.stock_push(jsonb_build_array(jsonb_build_object('id', 'i1', 'data', '{"id":"i1","name":"Strips","qty":0.5}'::jsonb, 'updated_at', clock_timestamp() + interval '1 second', 'base', ts)));
  if w <> '{i1}' or (select data->>'qty' from public.records where user_id = o and store = 'item' and id = 'i1') <> '0.5' then raise exception 'FAIL the host''s merged item was refused: %', w; end if;
  -- An older app still writes the row itself.
  update public.records set data = data || '{"qty":3}', updated_at = clock_timestamp() + interval '2 seconds' where user_id = o and store = 'item' and id = 'i1';
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'FAIL an older app could not write'; end if;
  ok := ok + 4;

  -- Deleting a private item does not reveal its discussion, its moves or its trace.
  select updated_at into ts from public.records where user_id = o and store = 'item' and id = 'i2';
  w := public.stock_push(jsonb_build_array(jsonb_build_object('id', 'i2', 'data', null, 'deleted', true, 'updated_at', clock_timestamp(), 'base', ts)));
  if w <> '{i2}' then raise exception 'FAIL the host could not delete an item'; end if;
  -- And making one private hides it at once.
  update public.records set data = data || '{"private":true}', updated_at = clock_timestamp() + interval '1 second' where user_id = o and store = 'item' and id = 'i3';
  perform set_config('request.jwt.claims', json_build_object('sub', m, 'role', 'authenticated')::text, true);
  select string_agg(store || '/' || id, ',' order by store, id) into t from public.records where user_id = o and (id in ('i2', 'mv2', 'i3'));
  if t is not null then raise exception 'FAIL member sees %', t; end if;
  select count(*) into n from public.messages where owner_id = o and thread = 'item:i2';
  if n <> 0 then raise exception 'FAIL a deleted private item''s discussion shows'; end if;
  ok := ok + 3;

  /* ---------- Leaving stops it at once ---------- */
  delete from public.shares where owner_id = o and member_id = m;
  begin
    perform public.stock_change(o, 'i1', 1, '{"id":"y1","reason":"restock"}');
    raise exception 'FAIL someone who left changed the stock';
  exception when no_data_found then ok := ok + 1;
  end;

  /* ---------- "Fait" in a notification (service role), and anonymous ---------- */
  perform set_config('role', 'service_role', true);
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  j := public.stock_change(o, 'i1', -1, '{"id":"s1","reason":"use","reminderId":"r2","occurrence":"2026-12-23 09:00","at":1766476800000}');
  select data into j from public.records where user_id = o and store = 'move' and id = 's1';
  if j ? 'by' or j->>'at' <> '1766476800000' then raise exception 'FAIL service move %', j; end if;
  ok := ok + 1;
  perform set_config('role', 'anon', true);
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  foreach t in array array['stock_change(null, null, 1, null)', 'stock_edit(null, null, null)', 'stock_push(null)', 'item_visible(null, null, null)'] loop
    begin
      execute 'select public.' || t;
      raise exception 'FAIL anon calls %', t;
    exception when insufficient_privilege then ok := ok + 1;
    end;
  end loop;

  raise exception 'ALL_OK % checks', ok;
end;
$$;
