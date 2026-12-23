-- Instant connection: every rule. Run after 20270103000000_connect.sql (SQL editor, or the Management
-- API's database/query). Everything runs in one block that ends with an exception, so nothing it
-- creates is kept: the expected result is the error "ALL_OK …". Any other error names the failed check.
do $$
declare
  o uuid := gen_random_uuid();   -- shares their data
  o2 uuid := gen_random_uuid();  -- another who would like to
  r uuid := gen_random_uuid();   -- will see it
  r2 uuid := gen_random_uuid();  -- another receiver
  k uuid := gen_random_uuid();   -- already in o's circle, before any of this
  d uuid := gen_random_uuid();   -- a dev account
  x uuid := gen_random_uuid();   -- no name yet
  tag_r text := 'r_' || left(replace(r::text, '-', ''), 12);
  tag_d text := 'd_' || left(replace(d::text, '-', ''), 12);
  tag_n text := 'n_' || left(replace(r::text, '-', ''), 12);
  none jsonb := '{"people": []}';
  j jsonb;
  v jsonb;
  tok uuid;
  tok2 uuid;
  req uuid;
  code text;
  code2 text;
  wrong text;
  t text;
  n int;
  ok int := 0;
  before text;
begin
  /* ---------- Setup (as the database owner) ---------- */
  delete from public.app_config where key = 'env'; -- as on production, wherever this runs
  insert into auth.users (id, email) select u, u || '@test.invalid' from unnest(array[o, o2, r, r2, k, d, x]) u;
  insert into public.consents (user_id, version, given) values (o, 1, true), (o2, 1, true);
  insert into public.profiles (user_id, name) values (o, 'Owner'), (o2, 'Owner 2'), (r, 'Receiver'), (r2, 'Receiver 2'), (k, 'Known'), (d, 'Dev');
  insert into public.shares (owner_id, member_id, role, scopes, notify) values (o, k, 'editor', '{diabetes,reminders}', '{reminders}');
  insert into public.invites (code_hash, owner_id, role, scopes) values (encode(sha256(o::text::bytea), 'hex'), o, 'viewer', '{lists}');
  insert into public.messages (owner_id, thread, author_id, body) values (o, 'reminder:r1', k, 'kept');
  select string_agg(s::text, '|') || (select string_agg(i::text, '|') from public.invites i where owner_id = o) || (select string_agg(m::text, '|') from public.messages m where owner_id = o)
    into before from public.shares s where owner_id = o;

  /* ---------- No direct access, nothing signed out ---------- */
  perform set_config('request.jwt.claims', json_build_object('sub', o, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  foreach t in array array['connect_tags', 'connect_tags_freed', 'connect_available', 'connect_requests', 'connect_blocks', 'connect_hits'] loop
    begin
      execute format('select 1 from public.%I', t);
      raise exception 'FAIL % read from the app', t;
    exception when insufficient_privilege then ok := ok + 1; end;
    begin
      execute format('delete from public.%I', t);
      raise exception 'FAIL % emptied from the app', t;
    exception when insufficient_privilege then ok := ok + 1; end;
  end loop;
  foreach t in array array['connect_me()', 'connect_clean()', format('connect_view(%L)', r), format('connect_open_to(%L, %L)', o, r), format('connect_hit(%L, ''ask'', 1, ''1 hour'')', r)] loop
    begin
      execute 'select public.' || t;
      raise exception 'FAIL helper % from the app', t;
    exception when insufficient_privilege then ok := ok + 1; end;
  end loop;
  perform set_config('role', 'anon', true);
  perform set_config('request.jwt.claims', '{}', true);
  foreach t in array array['connect_state()', 'connect_start()', 'connect_stop()', 'connect_blocked()', 'connect_set_tag(''abc'')', 'connect_find(''abc'')', format('connect_ask(%L, ''viewer'', ''{lists}'')', r),
    format('connect_accept(%L)', r), format('connect_confirm(%L, ''000000'')', r), format('connect_end(%L)', r), format('connect_block(%L)', r), format('connect_unblock(%L)', r)] loop
    begin
      execute 'select public.' || t;
      raise exception 'FAIL % signed out', t;
    exception when insufficient_privilege then ok := ok + 1; end;
  end loop;
  perform set_config('role', 'authenticated', true);

  /* ---------- @tag ---------- */
  perform set_config('request.jwt.claims', json_build_object('sub', r, 'role', 'authenticated')::text, true);
  if public.connect_set_tag('@' || upper(tag_r))->>'tag' <> tag_r then raise exception 'FAIL tag kept in small letters'; end if;
  foreach t in array array['ab', 'a b c', 'été', 'a-b-c', repeat('a', 21), ''] loop
    if public.connect_set_tag(t)->>'error' is distinct from 'form' then raise exception 'FAIL tag % accepted', t; end if;
  end loop;
  foreach t in array array['remeed', 'my_remeed', 'Admin', 'ad_min', 'support_fr', 'sos', '___'] loop
    j := public.connect_set_tag(t);
    if j->>'error' is distinct from 'taken' or j->>'tag' <> tag_r then raise exception 'FAIL reserved tag %: %', t, j; end if;
  end loop;
  ok := ok + 3;
  -- Someone else's, in any case; and after ten tries, no answer.
  perform set_config('request.jwt.claims', json_build_object('sub', o2, 'role', 'authenticated')::text, true);
  if public.connect_set_tag(upper(tag_r))->>'error' is distinct from 'taken' then raise exception 'FAIL tag taken twice'; end if;
  for i in 1 .. 9 loop
    j := public.connect_set_tag(tag_r);
  end loop;
  if j->>'error' <> 'taken' then raise exception 'FAIL tag tries stopped early %', j; end if;
  if public.connect_set_tag(tag_r)->>'error' is distinct from 'rate' then raise exception 'FAIL tags can be tried for ever'; end if;
  ok := ok + 3;
  -- Changed: the old one is held for 30 days, for others only; four times in 30 days.
  perform set_config('request.jwt.claims', json_build_object('sub', r, 'role', 'authenticated')::text, true);
  if public.connect_set_tag(tag_n)->>'tag' <> tag_n then raise exception 'FAIL tag changed'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', r2, 'role', 'authenticated')::text, true);
  j := public.connect_set_tag(tag_r);
  if j->>'error' is distinct from 'taken' or j->>'tag' is not null then raise exception 'FAIL a freed tag was taken by another %', j; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', r, 'role', 'authenticated')::text, true);
  if public.connect_set_tag(tag_r)->>'tag' <> tag_r then raise exception 'FAIL own freed tag back'; end if;
  if public.connect_set_tag(null)->>'tag' is not null then raise exception 'FAIL tag given up'; end if;
  perform set_config('role', 'postgres', true);
  delete from public.connect_hits where user_id = r and kind = 'tag_try';
  perform set_config('role', 'authenticated', true);
  if public.connect_set_tag(tag_r)->>'tag' <> tag_r then raise exception 'FAIL fourth choice'; end if;
  if public.connect_set_tag(tag_n || 'z')->>'error' is distinct from 'changes' then raise exception 'FAIL a fifth change in 30 days'; end if;
  perform set_config('role', 'postgres', true);
  update public.connect_tags_freed set freed_at = now() - interval '31 days' where tag = tag_n;
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', r2, 'role', 'authenticated')::text, true);
  if public.connect_set_tag(tag_n)->>'tag' is distinct from tag_n then raise exception 'FAIL a tag free for 31 days'; end if;
  ok := ok + 7;

  /* ---------- Found only while available; every other case gives the same answer ---------- */
  perform set_config('request.jwt.claims', json_build_object('sub', o, 'role', 'authenticated')::text, true);
  if public.connect_find(tag_r) <> none then raise exception 'FAIL found by having a tag'; end if;
  if public.connect_find('nobody_here_1') <> none then raise exception 'FAIL unknown tag'; end if;
  if public.connect_find(p_token => gen_random_uuid()) <> none then raise exception 'FAIL unknown token'; end if;
  ok := ok + 3;
  perform set_config('request.jwt.claims', json_build_object('sub', x, 'role', 'authenticated')::text, true);
  if public.connect_start()->>'error' is distinct from 'name' then raise exception 'FAIL available without a name'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', r, 'role', 'authenticated')::text, true);
  if public.connect_start(91, 0)->>'error' is distinct from 'form' or public.connect_start(48)->>'error' is distinct from 'form' then raise exception 'FAIL odd positions'; end if;
  j := public.connect_start();
  tok := (j->'available'->>'token')::uuid;
  if tok is null or (j->'available'->>'left')::int not between 295 and 300 or (j->'available'->>'near')::boolean then raise exception 'FAIL available %', j; end if;
  -- It rests on nothing of their own: r never agreed to online storage.
  if exists (select 1 from public.consents where user_id = r) then raise exception 'FAIL setup'; end if;
  if public.connect_find(tag_r) <> none then raise exception 'FAIL finds oneself'; end if;
  ok := ok + 4;

  perform set_config('request.jwt.claims', json_build_object('sub', o, 'role', 'authenticated')::text, true);
  j := public.connect_find('@' || upper(tag_r));
  if j <> jsonb_build_object('people', jsonb_build_array(jsonb_build_object('token', tok, 'name', 'Receiver', 'already', false))) then raise exception 'FAIL found by tag %', j; end if;
  if public.connect_find(p_token => tok) <> j then raise exception 'FAIL found by QR code'; end if;
  if public.connect_find(p_lat => 48.8566, p_lon => 2.3522) <> none then raise exception 'FAIL nearby without having asked for it'; end if;
  if public.connect_find(tag_r, tok)->>'error' <> 'form' or public.connect_find()->>'error' <> 'form' then raise exception 'FAIL two ways at once'; end if;
  ok := ok + 4;

  -- Nearby: the position is rounded, kept there only, and never given back.
  perform set_config('request.jwt.claims', json_build_object('sub', r, 'role', 'authenticated')::text, true);
  j := public.connect_start(48.85661234, 2.35221234);
  if (j->'available'->>'token')::uuid <> tok or not (j->'available'->>'near')::boolean then raise exception 'FAIL nearby on %', j; end if;
  if j::text ~ '48\.8' then raise exception 'FAIL position given back'; end if;
  perform set_config('role', 'postgres', true);
  select lat || '/' || lon into t from public.connect_available where user_id = r;
  if t <> '48.857/2.352' then raise exception 'FAIL position kept as %', t; end if;
  perform set_config('role', 'authenticated', true);
  if public.export_stored()::text ~ '48\.8' or public.export_stored()->'connect'->>'available_until' is null then raise exception 'FAIL position in the export'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', o, 'role', 'authenticated')::text, true);
  j := public.connect_find(p_lat => 48.8580, p_lon => 2.3530);
  if j->'people'->0->>'name' is distinct from 'Receiver' or j::text ~ ('48\.|2\.35|' || tag_r) then raise exception 'FAIL nearby %', j; end if;
  if public.connect_find(p_lat => 48.8620, p_lon => 2.3522) <> none then raise exception 'FAIL found 600 m away'; end if;
  ok := ok + 6;

  -- A dev account is neither found nor served; a blocked sender is told what everyone else is.
  perform set_config('request.jwt.claims', json_build_object('sub', d, 'role', 'authenticated')::text, true);
  perform public.connect_set_tag(tag_d);
  tok2 := (public.connect_start(48.857, 2.352)->'available'->>'token')::uuid;
  perform set_config('role', 'postgres', true);
  perform public.set_dev(d || '@test.invalid');
  insert into public.connect_blocks (blocker_id, blocked_id, name) values (r, o2, 'Owner 2');
  perform set_config('role', 'authenticated', true);
  foreach t in array array['connect_state()', 'connect_start()', 'connect_find(''abc'')'] loop
    begin
      execute 'select public.' || t;
      raise exception 'FAIL % for a dev account', t;
    exception when insufficient_privilege then ok := ok + 1; end;
  end loop;
  perform set_config('request.jwt.claims', json_build_object('sub', o2, 'role', 'authenticated')::text, true);
  if public.connect_find(tag_d) <> none or public.connect_find(p_token => tok2) <> none then raise exception 'FAIL a dev account is found'; end if;
  if public.connect_find(tag_r) <> none or public.connect_find(p_token => tok) <> none or public.connect_find(p_lat => 48.857, p_lon => 2.352) <> none then raise exception 'FAIL blocked, and finds'; end if;
  select string_agg(distinct a::text, '|') into t from (
    select public.connect_ask(q, 'viewer', '{lists}') a from unnest(array[tok, tok2, gen_random_uuid()]) q) s;
  if t <> '{"tag": null, "error": "gone", "incoming": null, "outgoing": null, "available": null}' then raise exception 'FAIL blocked, dev and unknown differ: %', t; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', r, 'role', 'authenticated')::text, true);
  if public.connect_state()->'incoming' <> 'null' or public.connect_state()->'available'->>'token' is distinct from tok::text then raise exception 'FAIL the blocked sender disturbed'; end if;
  ok := ok + 4;

  /* ---------- Asking ---------- */
  perform set_config('request.jwt.claims', json_build_object('sub', x, 'role', 'authenticated')::text, true);
  -- Said no: the same refusal as for an invitation, with either consent migration.
  perform public.consent_withdraw(1);
  if public.connect_ask(tok, 'viewer', '{lists}')->>'error' is distinct from 'consent' then raise exception 'FAIL shares without consent'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', o, 'role', 'authenticated')::text, true);
  if public.connect_ask(tok, 'owner', '{lists}')->>'error' <> 'form' or public.connect_ask(tok, 'viewer', '{}')->>'error' <> 'form' or public.connect_ask(tok, 'viewer', '{care}')->>'error' <> 'form'
    or public.connect_ask(tok, null, '{lists}')->>'error' <> 'form' or public.connect_ask(tok, 'viewer', array[null]::text[])->>'error' <> 'form' then raise exception 'FAIL odd shares'; end if;
  j := public.connect_ask(tok, 'viewer', '{reminders,lists,lists}');
  req := (j->'outgoing'->>'id')::uuid;
  if j ? 'error' or j->'outgoing'->>'state' <> 'asked' or j->'outgoing'->>'name' <> 'Receiver' or j->'outgoing'->>'person' is not null
    or (j->'outgoing'->>'left')::int not between 115 and 120 then raise exception 'FAIL asked %', j; end if;
  ok := ok + 3;
  perform set_config('role', 'postgres', true);
  if exists (select 1 from public.connect_available where user_id = r) then raise exception 'FAIL still available, position kept'; end if;
  if exists (select 1 from public.shares where member_id = r) then raise exception 'FAIL shared before the code'; end if;
  delete from public.connect_blocks where blocker_id = r;
  perform set_config('role', 'authenticated', true);
  -- One at a time: neither a second sender, nor a second request, nor available again meanwhile.
  perform set_config('request.jwt.claims', json_build_object('sub', o2, 'role', 'authenticated')::text, true);
  if public.connect_ask(tok, 'viewer', '{lists}')->>'error' is distinct from 'gone' then raise exception 'FAIL a second sender'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', r, 'role', 'authenticated')::text, true);
  if public.connect_start()->>'error' is distinct from 'open' then raise exception 'FAIL available during a request'; end if;
  j := public.connect_state();
  if j->'incoming'->>'name' <> 'Owner' or j->'incoming'->>'role' <> 'viewer' or j->'incoming'->'scopes' <> '["lists", "reminders"]' or j->'incoming'->>'person' is not null then raise exception 'FAIL what the receiver sees %', j; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', r2, 'role', 'authenticated')::text, true);
  tok2 := (public.connect_start()->'available'->>'token')::uuid;
  perform set_config('request.jwt.claims', json_build_object('sub', o, 'role', 'authenticated')::text, true);
  if public.connect_ask(tok2, 'viewer', '{lists}')->>'error' is distinct from 'open' then raise exception 'FAIL two requests at once'; end if;
  perform set_config('role', 'postgres', true);
  begin
    insert into public.connect_requests (owner_id, member_id, role, scopes) values (o2, r, 'viewer', '{lists}');
    raise exception 'FAIL two open requests for one receiver';
  exception when unique_violation then null; end;
  begin
    insert into public.connect_requests (owner_id, member_id, role, scopes) values (o, r2, 'viewer', '{lists}');
    raise exception 'FAIL two open requests for one sender';
  exception when unique_violation then null; end;
  perform set_config('role', 'authenticated', true);
  ok := ok + 8;

  /* ---------- Not theirs: a stranger with the request's id ---------- */
  perform set_config('request.jwt.claims', json_build_object('sub', o2, 'role', 'authenticated')::text, true);
  if public.connect_accept(req) ? 'code' then raise exception 'FAIL a stranger accepts'; end if;
  perform public.connect_end(req);
  if public.connect_block(req)->>'error' <> 'gone' then raise exception 'FAIL a stranger blocks'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', o, 'role', 'authenticated')::text, true);
  if public.connect_accept(req) ? 'code' then raise exception 'FAIL the sender accepts for the other'; end if;
  if public.connect_confirm(req, '123456')->>'error' <> 'gone' then raise exception 'FAIL confirmed before the yes'; end if;
  if public.connect_state()->'outgoing'->>'state' <> 'asked' then raise exception 'FAIL a stranger ended it'; end if;
  ok := ok + 5;

  /* ---------- Refused: told plainly, nothing shared ---------- */
  perform set_config('request.jwt.claims', json_build_object('sub', r, 'role', 'authenticated')::text, true);
  if public.connect_end(req)->'incoming'->>'state' <> 'ended' then raise exception 'FAIL refused'; end if;
  if public.connect_accept(req) ? 'code' then raise exception 'FAIL accepted after refusing'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', o, 'role', 'authenticated')::text, true);
  v := public.connect_state()->'outgoing';
  if v->>'state' <> 'ended' or v->>'left' <> '0' then raise exception 'FAIL the sender is not told %', v; end if;
  ok := ok + 3;

  /* ---------- Accepted: the code ---------- */
  -- r, reachable again, and a wrong code five times.
  perform set_config('request.jwt.claims', json_build_object('sub', r, 'role', 'authenticated')::text, true);
  tok := (public.connect_start()->'available'->>'token')::uuid;
  perform set_config('request.jwt.claims', json_build_object('sub', o, 'role', 'authenticated')::text, true);
  req := (public.connect_ask(tok, 'viewer', '{reminders}')->'outgoing'->>'id')::uuid;
  perform set_config('request.jwt.claims', json_build_object('sub', r, 'role', 'authenticated')::text, true);
  code := public.connect_accept(req)->>'code';
  if code !~ '^[0-9]{6}$' then raise exception 'FAIL code %', code; end if;
  if public.connect_state()::text ~ code then raise exception 'FAIL the code shows again'; end if;
  perform set_config('role', 'postgres', true);
  select q::text into t from public.connect_requests q where id = req;
  if position(',' || code || ',' in t) > 0 or (select code_hash from public.connect_requests where id = req) !~ '^[0-9a-f]{64}$' then raise exception 'FAIL code in clear'; end if;
  perform set_config('role', 'authenticated', true);
  ok := ok + 3;
  -- The page was reloaded: a new code, the old one is no longer good.
  code2 := public.connect_accept(req)->>'code';
  wrong := lpad(((code2::int + 1) % 1000000)::text, 6, '0');
  -- Someone else who heard it can't use it, and costs no try.
  perform set_config('request.jwt.claims', json_build_object('sub', o2, 'role', 'authenticated')::text, true);
  if public.connect_confirm(req, code2)->>'error' <> 'gone' then raise exception 'FAIL another sender uses the code'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', o, 'role', 'authenticated')::text, true);
  if code <> code2 then
    if public.connect_confirm(req, code)->>'error' <> 'wrong' then raise exception 'FAIL the replaced code'; end if;
  else
    perform public.connect_confirm(req, wrong);
  end if;
  j := public.connect_confirm(req, null);
  if j->>'error' <> 'wrong' or j->>'tries' <> '3' then raise exception 'FAIL second try %', j; end if;
  j := public.connect_confirm(req, left(code2, 5));
  j := public.connect_confirm(req, wrong);
  if j->>'tries' <> '1' or j->'outgoing'->>'state' <> 'accepted' then raise exception 'FAIL fourth try %', j; end if;
  j := public.connect_confirm(req, wrong);
  if j->>'tries' <> '0' or j->'outgoing'->>'state' <> 'ended' then raise exception 'FAIL fifth try %', j; end if;
  j := public.connect_confirm(req, code2);
  if j->>'error' <> 'gone' then raise exception 'FAIL the right code after five wrong ones'; end if;
  perform set_config('role', 'postgres', true);
  if exists (select 1 from public.shares where member_id = r) then raise exception 'FAIL shared after five wrong codes'; end if;
  perform set_config('role', 'authenticated', true);
  ok := ok + 7;

  -- Too late: to answer, then to type the code, then to be found.
  perform set_config('request.jwt.claims', json_build_object('sub', r, 'role', 'authenticated')::text, true);
  tok := (public.connect_start()->'available'->>'token')::uuid;
  perform set_config('request.jwt.claims', json_build_object('sub', o, 'role', 'authenticated')::text, true);
  req := (public.connect_ask(tok, 'viewer', '{reminders}')->'outgoing'->>'id')::uuid;
  perform set_config('role', 'postgres', true);
  update public.connect_requests set expires_at = clock_timestamp() - interval '1 second' where id = req;
  perform set_config('role', 'authenticated', true);
  if public.connect_state()->'outgoing'->>'state' <> 'ended' then raise exception 'FAIL ignored, and still waiting'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', r, 'role', 'authenticated')::text, true);
  if public.connect_accept(req) ? 'code' then raise exception 'FAIL accepted too late'; end if;
  tok := (public.connect_start()->'available'->>'token')::uuid;
  if tok is null then raise exception 'FAIL not available again after an ignored request'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', o, 'role', 'authenticated')::text, true);
  req := (public.connect_ask(tok, 'viewer', '{reminders}')->'outgoing'->>'id')::uuid;
  perform set_config('request.jwt.claims', json_build_object('sub', r, 'role', 'authenticated')::text, true);
  code := public.connect_accept(req)->>'code';
  perform set_config('role', 'postgres', true);
  update public.connect_requests set expires_at = clock_timestamp() - interval '1 second' where id = req;
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', o, 'role', 'authenticated')::text, true);
  if public.connect_confirm(req, code)->>'error' <> 'gone' then raise exception 'FAIL an expired code'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', r, 'role', 'authenticated')::text, true);
  tok := (public.connect_start(48.857, 2.352)->'available'->>'token')::uuid;
  perform set_config('role', 'postgres', true);
  update public.connect_available set expires_at = clock_timestamp() - interval '1 second' where user_id = r;
  perform set_config('role', 'authenticated', true);
  if public.connect_state()->'available' <> 'null' then raise exception 'FAIL available after 5 minutes'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', o, 'role', 'authenticated')::text, true);
  if public.connect_ask(tok, 'viewer', '{reminders}')->>'error' <> 'gone' then raise exception 'FAIL asked after 5 minutes'; end if;
  perform set_config('role', 'postgres', true);
  if exists (select 1 from public.connect_available where user_id = r) then raise exception 'FAIL an old position stays'; end if;
  if (select command from cron.job where jobname = 'remeed-connect') not like '%connect_clean%' then raise exception 'FAIL no timer'; end if;
  begin
    insert into public.connect_available (user_id, expires_at) values (r, now() + interval '1 hour');
    raise exception 'FAIL available for an hour';
  exception when check_violation then null; end;
  perform set_config('role', 'authenticated', true);
  ok := ok + 9;

  -- Stopped: nothing left.
  perform set_config('request.jwt.claims', json_build_object('sub', r, 'role', 'authenticated')::text, true);
  perform public.connect_start(48.857, 2.352);
  if public.connect_stop()->'available' <> 'null' then raise exception 'FAIL stop'; end if;
  perform set_config('role', 'postgres', true);
  if exists (select 1 from public.connect_available where user_id = r) then raise exception 'FAIL stopped, and a position stays'; end if;
  perform set_config('role', 'authenticated', true);
  ok := ok + 1;

  /* ---------- Limits ---------- */
  perform set_config('role', 'postgres', true);
  delete from public.connect_hits;
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', o2, 'role', 'authenticated')::text, true);
  for i in 1 .. 20 loop
    if public.connect_find('nobody_here_1') <> none then raise exception 'FAIL search %', i; end if;
  end loop;
  if public.connect_find(tag_r)->>'error' is distinct from 'rate' then raise exception 'FAIL a 21st search'; end if;
  for i in 1 .. 10 loop
    if public.connect_ask(gen_random_uuid(), 'viewer', '{lists}')->>'error' <> 'gone' then raise exception 'FAIL request %', i; end if;
  end loop;
  if public.connect_ask(gen_random_uuid(), 'viewer', '{lists}')->>'error' <> 'rate' then raise exception 'FAIL an 11th request'; end if;
  perform set_config('role', 'postgres', true);
  update public.connect_hits set at = at - interval '61 minutes' where user_id = o2;
  perform set_config('role', 'authenticated', true);
  if public.connect_find('nobody_here_1') <> none or public.connect_ask(gen_random_uuid(), 'viewer', '{lists}')->>'error' <> 'gone' then raise exception 'FAIL limited for ever'; end if;
  ok := ok + 3;

  /* ---------- Blocking, listing, undoing ---------- */
  perform set_config('request.jwt.claims', json_build_object('sub', r, 'role', 'authenticated')::text, true);
  tok := (public.connect_start()->'available'->>'token')::uuid;
  perform set_config('request.jwt.claims', json_build_object('sub', o2, 'role', 'authenticated')::text, true);
  req := (public.connect_ask(tok, 'viewer', '{lists}')->'outgoing'->>'id')::uuid;
  if req is null then raise exception 'FAIL o2 asks'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', r, 'role', 'authenticated')::text, true);
  if public.connect_block(req)->'incoming'->>'state' <> 'ended' then raise exception 'FAIL blocking ends the request'; end if;
  j := public.connect_blocked();
  if jsonb_array_length(j) <> 1 or j->0->>'name' <> 'Owner 2' or j::text ~ o2::text then raise exception 'FAIL the list of blocked people %', j; end if;
  tok := (public.connect_start()->'available'->>'token')::uuid;
  perform set_config('request.jwt.claims', json_build_object('sub', o2, 'role', 'authenticated')::text, true);
  -- As after a refusal, in every word.
  v := public.connect_state()->'outgoing';
  if v->>'state' <> 'ended' or v ? 'blocked' then raise exception 'FAIL a blocked sender is told %', v; end if;
  if public.connect_find(tag_r) <> none or public.connect_ask(tok, 'viewer', '{lists}')->>'error' <> 'gone' then raise exception 'FAIL blocked, and gets through'; end if;
  if public.connect_unblock((j->0->>'id')::uuid) <> '[]' then raise exception 'FAIL reads the blocks of others'; end if;
  if public.connect_find(tag_r) <> none then raise exception 'FAIL unblocked oneself'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', r, 'role', 'authenticated')::text, true);
  if public.connect_unblock((j->0->>'id')::uuid) <> '[]' then raise exception 'FAIL unblock'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', o2, 'role', 'authenticated')::text, true);
  if jsonb_array_length(public.connect_find(tag_r)->'people') <> 1 then raise exception 'FAIL still blocked'; end if;
  ok := ok + 7;

  /* ---------- Connected ---------- */
  perform set_config('request.jwt.claims', json_build_object('sub', o, 'role', 'authenticated')::text, true);
  -- Being the one who asks ends one's own availability.
  perform public.connect_start();
  j := public.connect_ask(tok, 'editor', '{stock,reminders}');
  req := (j->'outgoing'->>'id')::uuid;
  if j->'available' <> 'null' or req is null then raise exception 'FAIL asking %', j; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', r, 'role', 'authenticated')::text, true);
  code := public.connect_accept(req)->>'code';
  perform set_config('request.jwt.claims', json_build_object('sub', o, 'role', 'authenticated')::text, true);
  j := public.connect_confirm(req, code);
  if j ? 'error' or j->'outgoing'->>'state' <> 'done' or j->'outgoing'->>'person' <> r::text then raise exception 'FAIL connected %', j; end if;
  if public.connect_confirm(req, code)->>'error' <> 'gone' then raise exception 'FAIL a code used twice'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', r, 'role', 'authenticated')::text, true);
  if public.connect_state()->'incoming'->>'person' <> o::text then raise exception 'FAIL the receiver is not told'; end if;
  if public.connect_block(req)->>'error' <> 'gone' then raise exception 'FAIL blocked once connected'; end if;
  select role || ':' || array_to_string(scopes, ',') || ':' || cardinality(notify) into t from public.shares where owner_id = o;
  if t <> 'editor:reminders,stock:0' then raise exception 'FAIL the share is %', t; end if;
  ok := ok + 6;

  -- Someone in the circle already: said, and nothing changes. Nor does it use up their availability.
  perform set_config('request.jwt.claims', json_build_object('sub', k, 'role', 'authenticated')::text, true);
  tok := (public.connect_start()->'available'->>'token')::uuid;
  perform set_config('request.jwt.claims', json_build_object('sub', o, 'role', 'authenticated')::text, true);
  if not (public.connect_find(p_token => tok)->'people'->0->>'already')::boolean then raise exception 'FAIL already: not said'; end if;
  if public.connect_ask(tok, 'viewer', '{lists}')->>'error' <> 'already' then raise exception 'FAIL already: asked'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', k, 'role', 'authenticated')::text, true);
  if public.connect_state()->'available' = 'null' then raise exception 'FAIL already: availability used up'; end if;
  perform public.connect_stop();
  ok := ok + 3;

  -- Joined by a link between the yes and the code: the link's terms stay.
  perform set_config('request.jwt.claims', json_build_object('sub', r2, 'role', 'authenticated')::text, true);
  tok := (public.connect_start()->'available'->>'token')::uuid;
  perform set_config('request.jwt.claims', json_build_object('sub', o, 'role', 'authenticated')::text, true);
  req := (public.connect_ask(tok, 'editor', '{stock}')->'outgoing'->>'id')::uuid;
  perform set_config('request.jwt.claims', json_build_object('sub', r2, 'role', 'authenticated')::text, true);
  code := public.connect_accept(req)->>'code';
  perform set_config('role', 'postgres', true);
  insert into public.shares (owner_id, member_id, role, scopes) values (o, r2, 'viewer', '{lists}');
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', o, 'role', 'authenticated')::text, true);
  if public.connect_confirm(req, code)->'outgoing'->>'state' <> 'done' then raise exception 'FAIL joined meanwhile'; end if;
  if (select role || scopes::text from public.shares where owner_id = o and member_id = r2) <> 'viewer{lists}' then raise exception 'FAIL an existing share was changed'; end if;
  ok := ok + 2;

  /* ---------- The circle's limit, once the plan is on sale ---------- */
  perform set_config('role', 'postgres', true);
  insert into public.app_config (key, value) values ('design', '{"selling": true}') on conflict (key) do update set value = excluded.value;
  delete from public.shares where owner_id = o2;
  insert into public.connect_available (user_id) values (r) returning token into tok;
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', o2, 'role', 'authenticated')::text, true);
  req := (public.connect_ask(tok, 'viewer', '{lists}')->'outgoing'->>'id')::uuid;
  if req is null then raise exception 'FAIL a first person refused'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', r, 'role', 'authenticated')::text, true);
  code := public.connect_accept(req)->>'code';
  -- The last place goes to someone else before the code is typed.
  perform set_config('role', 'postgres', true);
  insert into public.shares (owner_id, member_id, role, scopes) values (o2, k, 'viewer', '{lists}');
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', o2, 'role', 'authenticated')::text, true);
  j := public.connect_confirm(req, code);
  if j->>'error' <> 'full' or j->'outgoing'->>'state' <> 'ended' then raise exception 'FAIL a full circle at the code %', j; end if;
  perform set_config('role', 'postgres', true);
  if exists (select 1 from public.shares where owner_id = o2 and member_id = r) then raise exception 'FAIL a full circle took one more'; end if;
  insert into public.connect_available (user_id) values (r) returning token into tok;
  perform set_config('role', 'authenticated', true);
  if public.connect_ask(tok, 'viewer', '{lists}')->>'error' <> 'full' then raise exception 'FAIL asked with a full circle'; end if;
  perform set_config('role', 'postgres', true);
  update public.app_config set value = '{"selling": false}' where key = 'design';
  delete from public.connect_hits;
  ok := ok + 4;

  /* ---------- Consent withdrawn between the yes and the code ---------- */
  perform set_config('role', 'authenticated', true);
  req := (public.connect_ask(tok, 'viewer', '{lists}')->'outgoing'->>'id')::uuid;
  perform set_config('request.jwt.claims', json_build_object('sub', r, 'role', 'authenticated')::text, true);
  code := public.connect_accept(req)->>'code';
  perform set_config('request.jwt.claims', json_build_object('sub', o2, 'role', 'authenticated')::text, true);
  perform public.consent_withdraw(1);
  if public.connect_confirm(req, code)->>'error' <> 'consent' then raise exception 'FAIL shared after withdrawing'; end if;
  perform set_config('role', 'postgres', true);
  if exists (select 1 from public.connect_requests where owner_id = o2) or exists (select 1 from public.shares where owner_id = o2) then raise exception 'FAIL left after withdrawing'; end if;
  ok := ok + 2;

  /* ---------- Export, deleting the account, and nothing lost by those who were there before ---------- */
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', r, 'role', 'authenticated')::text, true);
  j := public.export_stored();
  if j->'connect'->'tag'->>'tag' <> tag_r or j->'profile'->>'name' <> 'Receiver' or jsonb_array_length(j->'connect'->'requests') = 0 then raise exception 'FAIL export %', j->'connect'; end if;
  if j::text ~ '"(lat|lon|token|code_hash)"' or j::text ~ o2::text then raise exception 'FAIL too much in the export'; end if;
  begin
    perform public.export_stored_before_connect();
    raise exception 'FAIL the inner export is open';
  exception when insufficient_privilege then null; end;
  perform set_config('role', 'postgres', true);
  -- All that was in the copy before is still in it, whatever wraps it since.
  if not j @> public.export_stored_before_connect() or not (j ?& array['account', 'profile', 'consents', 'shares', 'invites', 'messages', 'message_marks', 'thread_follows',
    'push_subscriptions', 'notifications_sent', 'widgets', 'sensor_link', 'carelink_link', 'plan', 'payments']) then raise exception 'FAIL the export lost keys'; end if;
  select string_agg(s::text, '|') || (select string_agg(i::text, '|') from public.invites i where owner_id = o) || (select string_agg(m::text, '|') from public.messages m where owner_id = o)
    into t from public.shares s where owner_id = o and member_id = k;
  if t is distinct from before then raise exception 'FAIL someone already there lost something'; end if;
  delete from auth.users where id = r;
  if exists (select 1 from public.connect_tags where user_id = r) or exists (select 1 from public.connect_requests where r in (owner_id, member_id)) or exists (select 1 from public.connect_hits where user_id = r) then
    raise exception 'FAIL left after deleting the account';
  end if;
  -- Its tag is held without it.
  if not exists (select 1 from public.connect_tags_freed where tag = tag_r and user_id is null) then raise exception 'FAIL the tag of a deleted account is free'; end if;
  ok := ok + 7;

  raise exception 'ALL_OK % checks', ok;
end;
$$;
