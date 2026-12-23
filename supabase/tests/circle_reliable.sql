-- Messages with their device's id, "Tout va bien ?" and phones gone silent. Run after
-- 20270105000000_circle_reliable.sql (SQL editor or the Management API's database/query). One block that
-- ends with an exception, so nothing it creates is kept: the expected result is the error "ALL_OK …".
do $$
declare
  o uuid := gen_random_uuid();   -- owner, agreed
  m uuid := gen_random_uuid();   -- in the owner's circle (reminders); never agreed to anything
  v uuid := gen_random_uuid();   -- in the owner's circle (stock)
  x uuid := gen_random_uuid();   -- stranger
  a uuid := gen_random_uuid();   -- a device's message id
  p uuid := gen_random_uuid();
  pic text := '/9j/4AAQSkZJRgABAQ==';
  q uuid;
  q2 uuid;
  n int;
  t text;
  j jsonb;
  ids uuid[];
  who uuid;
  ok int := 0;
begin
  /* ---------- Setup: a circle, its messages and devices from before ---------- */
  insert into auth.users (id, email) values
    (o, o || '@test.invalid'), (m, m || '@test.invalid'), (v, v || '@test.invalid'), (x, x || '@test.invalid');
  insert into public.consents (user_id, version, given) values (o, 1, true), (v, 1, true), (m, 1, false);
  insert into public.shares (owner_id, member_id, role, scopes, notify) values (o, m, 'viewer', '{reminders}', '{reminders}'), (o, v, 'editor', '{stock}', '{}');
  insert into public.messages (owner_id, thread, author_id, body) values (o, 'reminder:r1', m, 'before');

  /* ---------- 1. A message sent twice is there once ---------- */
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', m, 'role', 'authenticated')::text, true);
  insert into public.messages (id, owner_id, thread, author_id, body) values (a, o, 'reminder:r1', m, 'hello');
  begin
    insert into public.messages (id, owner_id, thread, author_id, body) values (a, o, 'reminder:r1', m, 'hello');
    raise exception 'FAIL posted twice';
  exception when unique_violation then ok := ok + 1;
  end;
  -- An app not updated yet: no id.
  insert into public.messages (owner_id, thread, author_id, body) values (o, 'reminder:r1', m, 'old app');
  select count(*) into n from public.messages;
  if n <> 3 then raise exception 'FAIL % messages', n; end if;
  ok := ok + 1;
  -- Nothing else opened: not the time, not someone else's name, not another thread, and an id never changes.
  begin
    insert into public.messages (id, owner_id, thread, author_id, body, created_at) values (gen_random_uuid(), o, 'reminder:r1', m, 'x', '2020-01-01');
    raise exception 'FAIL chose its time';
  exception when insufficient_privilege then ok := ok + 1;
  end;
  begin
    insert into public.messages (id, owner_id, thread, author_id, body) values (gen_random_uuid(), o, 'reminder:r1', o, 'x');
    raise exception 'FAIL wrote as someone else';
  exception when insufficient_privilege then ok := ok + 1;
  end;
  begin
    insert into public.messages (id, owner_id, thread, author_id, body) values (gen_random_uuid(), o, 'item:i1', m, 'x');
    raise exception 'FAIL wrote in a thread not shared';
  exception when insufficient_privilege then ok := ok + 1;
  end;
  begin
    update public.messages set id = gen_random_uuid() where id = a;
    raise exception 'FAIL changed an id';
  exception when insufficient_privilege then ok := ok + 1;
  end;
  begin
    insert into public.messages (id, owner_id, thread, author_id, body) values (gen_random_uuid(), o, 'reminder:r1', m, repeat('a', 2001));
    raise exception 'FAIL too long';
  exception when check_violation then ok := ok + 1;
  end;

  -- Photos: the same, both ways of calling it, and never in another account's name.
  if public.send_photo(o, 'reminder:r1', 'pic', pic, 10, 10, null, p, m) <> p then raise exception 'FAIL photo id'; end if;
  begin
    perform public.send_photo(o, 'reminder:r1', 'pic', pic, 10, 10, null, p, m);
    raise exception 'FAIL photo posted twice';
  exception when unique_violation then ok := ok + 1;
  end;
  perform public.send_photo(p_owner => o, p_thread => 'reminder:r1', p_body => '', p_data => pic, p_width => 10, p_height => 10, p_remind_at => null);
  select count(*) into n from public.message_photos;
  if n <> 2 then raise exception 'FAIL % photos', n; end if;
  begin
    perform public.send_photo(o, 'reminder:r1', 'pic', pic, 10, 10, null, gen_random_uuid(), v);
    raise exception 'FAIL a photo of another account went under this one';
  exception when insufficient_privilege then ok := ok + 1;
  end;
  ok := ok + 1;

  /* ---------- 2. Asking: either way along a share, nobody else ---------- */
  perform set_config('request.jwt.claims', json_build_object('sub', m, 'role', 'authenticated')::text, true);
  q := public.checkin_ask(o);
  if public.checkin_ask(o) <> q then raise exception 'FAIL two open questions'; end if;
  ok := ok + 1;
  begin
    perform public.checkin_ask(v); -- two members of one owner aren't linked
    raise exception 'FAIL asked a fellow member';
  exception when insufficient_privilege then ok := ok + 1;
  end;
  foreach who in array array[m, x, null] loop
    begin
      perform public.checkin_ask(who);
      raise exception 'FAIL asked %', who;
    exception when insufficient_privilege then ok := ok + 1;
    end;
  end loop;
  perform set_config('request.jwt.claims', json_build_object('sub', x, 'role', 'authenticated')::text, true);
  begin
    perform public.checkin_ask(o);
    raise exception 'FAIL a stranger asked';
  exception when insufficient_privilege then ok := ok + 1;
  end;
  begin
    perform public.checkin_tell(array[o]);
    raise exception 'FAIL a stranger told';
  exception when insufficient_privilege then ok := ok + 1;
  end;
  if public.checkin_answer(q, 'ok') <> 'gone' then raise exception 'FAIL a stranger answered'; end if;
  perform public.checkin_arrived();
  perform set_config('request.jwt.claims', json_build_object('sub', o, 'role', 'authenticated')::text, true);
  select count(*) into n from public.checkins where arrived_at is not null;
  if n <> 0 then raise exception 'FAIL a stranger said it arrived'; end if;
  ok := ok + 2;

  -- Read by the two, not by another member nor a stranger.
  foreach who in array array[o, m, v, x] loop
    perform set_config('request.jwt.claims', json_build_object('sub', who, 'role', 'authenticated')::text, true);
    select count(*) into n from public.checkins;
    if n <> (case when who in (o, m) then 1 else 0 end) then raise exception 'FAIL % rows read', n; end if;
    ok := ok + 1;
  end loop;

  -- The asker can't answer, nor say it arrived.
  perform set_config('request.jwt.claims', json_build_object('sub', m, 'role', 'authenticated')::text, true);
  if public.checkin_answer(q, 'ok') <> 'gone' then raise exception 'FAIL the asker answered'; end if;
  perform public.checkin_arrived();
  select count(*) into n from public.checkins where arrived_at is null;
  if n <> 1 then raise exception 'FAIL the asker said it arrived'; end if;
  ok := ok + 2;

  -- Nobody writes the table.
  begin
    insert into public.checkins (kind, person_id, other_id, state, answered_at) values ('tell', o, m, 'ok', now());
    raise exception 'FAIL forged an answer';
  exception when insufficient_privilege then ok := ok + 1;
  end;
  begin
    update public.checkins set state = 'ok', answered_at = now();
    raise exception 'FAIL changed one';
  exception when insufficient_privilege then ok := ok + 1;
  end;
  begin
    delete from public.checkins;
    raise exception 'FAIL deleted one';
  exception when insufficient_privilege then ok := ok + 1;
  end;
  begin
    perform public.checkin_answer_as(o, q, 'ok', null);
    raise exception 'FAIL answered for someone';
  exception when insufficient_privilege then ok := ok + 1;
  end;
  begin
    perform public.checkins_cleanup();
    raise exception 'FAIL cleaned up';
  exception when insufficient_privilege then ok := ok + 1;
  end;

  /* ---------- Answering ---------- */
  perform set_config('request.jwt.claims', json_build_object('sub', o, 'role', 'authenticated')::text, true);
  perform public.checkin_arrived();
  select count(*) into n from public.checkins where arrived_at is not null and answered_at is null;
  if n <> 1 then raise exception 'FAIL not marked arrived'; end if;
  insert into public.checkin_helpers (owner_id, member_id) values (o, v), (o, m);
  begin
    insert into public.checkin_helpers (owner_id, member_id) values (o, x);
    raise exception 'FAIL a stranger as helper';
  exception when foreign_key_violation then ok := ok + 1;
  end;
  begin
    insert into public.checkin_helpers (owner_id, member_id) values (v, o);
    raise exception 'FAIL chose for someone else';
  exception when insufficient_privilege then ok := ok + 1;
  end;
  begin
    perform public.checkin_answer(q, 'maybe');
    raise exception 'FAIL an answer that is none';
  exception when invalid_parameter_value then ok := ok + 1;
  end;
  if public.checkin_answer(q, 'ok', '  fine  ') <> 'ok' then raise exception 'FAIL not answered'; end if;
  if public.checkin_answer(q, 'ok') <> 'already' then raise exception 'FAIL answered twice'; end if;
  select note into t from public.checkins where id = q;
  if t <> 'fine' then raise exception 'FAIL note %', t; end if;
  select count(*) into n from public.checkins;
  if n <> 1 then raise exception 'FAIL "ok" told others'; end if;
  -- Help after "ok": the asker, and the helpers other than the asker, once.
  if public.checkin_answer(q, 'help', repeat('é', 300)) <> 'ok' then raise exception 'FAIL help refused'; end if;
  if public.checkin_answer(q, 'help') <> 'already' or public.checkin_answer(q, 'ok') <> 'already' then raise exception 'FAIL help taken back'; end if;
  select count(*) into n from public.checkins where kind = 'tell' and state = 'help' and person_id = o and other_id = v and char_length(note) = 200;
  if n <> 1 then raise exception 'FAIL % helpers told', n; end if;
  select count(*) into n from public.checkins;
  if n <> 2 then raise exception 'FAIL % rows after help', n; end if;
  ok := ok + 7;

  -- Someone who never agreed can be asked; their answer needs them to agree.
  q2 := public.checkin_ask(m);
  perform set_config('request.jwt.claims', json_build_object('sub', m, 'role', 'authenticated')::text, true);
  begin
    perform public.checkin_answer(q2, 'ok');
    raise exception 'FAIL answered without consent';
  exception when raise_exception then
    if sqlerrm <> 'consent_required' then raise; end if;
    ok := ok + 1;
  end;
  begin
    perform public.checkin_tell(array[o]);
    raise exception 'FAIL told without consent';
  exception when raise_exception then
    if sqlerrm <> 'consent_required' then raise; end if;
    ok := ok + 1;
  end;
  j := public.consent_state();
  if (select count(*) from public.checkins where person_id = m and answered_at is null) <> 1 then raise exception 'FAIL the question went'; end if;
  perform public.consent_give(1);
  if public.checkin_answer(q2, 'ok') <> 'ok' then raise exception 'FAIL answer after consent'; end if;
  ok := ok + 1;

  /* ---------- Good news by oneself ---------- */
  perform set_config('request.jwt.claims', json_build_object('sub', o, 'role', 'authenticated')::text, true);
  if public.checkin_tell(array[m, v, m, o], 'home') <> 2 then raise exception 'FAIL told'; end if;
  begin
    perform public.checkin_tell(array[m, x]);
    raise exception 'FAIL told a stranger';
  exception when insufficient_privilege then ok := ok + 1;
  end;
  begin
    perform public.checkin_tell('{}');
    raise exception 'FAIL told nobody';
  exception when insufficient_privilege then ok := ok + 1;
  end;
  ok := ok + 1;

  /* ---------- Limits: 6 an hour, a new question after an hour ---------- */
  perform set_config('role', 'none', true);
  insert into public.checkins (kind, person_id, other_id, state, asked_at, answered_at)
  select 'ask', o, m, 'ok', now() - i * interval '5 minutes', now() from generate_series(1, 5) i;
  insert into public.checkins (kind, person_id, other_id, state, asked_at, answered_at)
  select 'tell', o, m, 'ok', now() - i * interval '5 minutes', now() from generate_series(1, 5) i;
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', m, 'role', 'authenticated')::text, true);
  begin
    perform public.checkin_ask(o);
    raise exception 'FAIL a seventh question';
  exception when raise_exception then
    if sqlerrm <> 'too_many' then raise; end if;
    ok := ok + 1;
  end;
  perform set_config('request.jwt.claims', json_build_object('sub', o, 'role', 'authenticated')::text, true);
  begin
    perform public.checkin_tell(array[m]);
    raise exception 'FAIL a seventh "all is well"';
  exception when raise_exception then
    if sqlerrm <> 'too_many' then raise; end if;
    ok := ok + 1;
  end;
  perform set_config('role', 'none', true);
  delete from public.checkins where other_id = m and kind = 'ask';
  insert into public.checkins (id, kind, person_id, other_id, asked_at) values (q, 'ask', o, m, now() - interval '61 minutes');
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', m, 'role', 'authenticated')::text, true);
  if public.checkin_ask(o) = q then raise exception 'FAIL an old question kept open'; end if;
  select count(*) into n from public.checkins where kind = 'ask' and other_id = m;
  if n <> 1 then raise exception 'FAIL % questions after a new one', n; end if;
  ok := ok + 2;

  /* ---------- Muting: one's own, not known to the other ---------- */
  insert into public.checkin_mutes (user_id, other_id) values (m, o);
  begin
    insert into public.checkin_mutes (user_id, other_id) values (o, m);
    raise exception 'FAIL muted for someone else';
  exception when insufficient_privilege then ok := ok + 1;
  end;
  perform set_config('request.jwt.claims', json_build_object('sub', o, 'role', 'authenticated')::text, true);
  select count(*) into n from public.checkin_mutes;
  if n <> 0 then raise exception 'FAIL sees who muted them'; end if;
  ok := ok + 1;

  /* ---------- 7 days ---------- */
  perform set_config('role', 'none', true);
  insert into public.checkins (id, kind, person_id, other_id, state, asked_at, answered_at) values (gen_random_uuid(), 'tell', o, m, 'ok', now() - interval '8 days', now());
  perform set_config('role', 'authenticated', true);
  select count(*) into n from public.checkins where asked_at < now() - interval '7 days';
  if n <> 0 then raise exception 'FAIL an old one still shows'; end if;
  perform set_config('role', 'none', true);
  perform public.checkins_cleanup();
  select count(*) into n from public.checkins where asked_at < now() - interval '7 days';
  if n <> 0 then raise exception 'FAIL not cleaned up'; end if;
  ok := ok + 2;

  /* ---------- 3. Phones gone silent ---------- */
  perform set_config('role', 'authenticated', true);
  -- No device at all: the owner knows, and the one they share reminders with. Not the one with stock.
  perform set_config('request.jwt.claims', json_build_object('sub', o, 'role', 'authenticated')::text, true);
  ids := array(select public.circle_silent());
  if ids <> array[o] then raise exception 'FAIL own silence: %', ids; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', m, 'role', 'authenticated')::text, true);
  if array(select public.circle_silent()) <> array[o] then raise exception 'FAIL not told'; end if;
  foreach who in array array[v, x] loop
    perform set_config('request.jwt.claims', json_build_object('sub', who, 'role', 'authenticated')::text, true);
    if exists (select public.circle_silent()) then raise exception 'FAIL told without being concerned'; end if;
  end loop;
  begin
    select count(*) into n from public.push_silence;
    raise exception 'FAIL reads the table';
  exception when insufficient_privilege then ok := ok + 1;
  end;
  ok := ok + 4;
  -- Chosen on a reminder that insists: told too.
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
  insert into public.records (user_id, store, id, data, updated_at) values (o, 'reminder', 'r1', jsonb_build_object('id', 'r1', 'insist', true, 'alert', jsonb_build_array(v)), now());
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', v, 'role', 'authenticated')::text, true);
  if array(select public.circle_silent()) <> array[o] then raise exception 'FAIL chosen, not told'; end if;
  ok := ok + 1;

  -- A device: no longer silent. Refused: silent again, the owner first.
  perform set_config('request.jwt.claims', json_build_object('sub', o, 'role', 'authenticated')::text, true);
  insert into public.push_subscriptions (endpoint, user_id, p256dh, auth) values ('https://web.push.apple.com/' || o, o, 'k', 'a'), ('https://web.push.apple.com/2' || o, o, 'k', 'a');
  if exists (select public.circle_silent()) then raise exception 'FAIL silent with a device'; end if;
  perform set_config('role', 'none', true);
  update public.push_subscriptions set refused_at = now() where endpoint = 'https://web.push.apple.com/' || o;
  if exists (select 1 from public.push_silence where user_id = o) then raise exception 'FAIL silent with one device left'; end if;
  delete from public.push_subscriptions where endpoint = 'https://web.push.apple.com/2' || o;
  if not exists (select 1 from public.push_silence where user_id = o) then raise exception 'FAIL not noted'; end if;
  perform set_config('role', 'authenticated', true);
  if array(select public.circle_silent()) <> array[o] then raise exception 'FAIL the person is not told first'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', m, 'role', 'authenticated')::text, true);
  if exists (select public.circle_silent()) then raise exception 'FAIL told at once'; end if;
  perform set_config('role', 'none', true);
  update public.push_silence set since = now() - interval '3 hours' where user_id = o;
  perform set_config('role', 'authenticated', true);
  if array(select public.circle_silent()) <> array[o] then raise exception 'FAIL never told'; end if;
  perform set_config('role', 'none', true);
  update public.push_subscriptions set refused_at = null where user_id = o;
  if exists (select 1 from public.push_silence where user_id = o) then raise exception 'FAIL still silent'; end if;
  ok := ok + 7;

  /* ---------- Who a call for help can't ring ---------- */
  perform set_config('request.jwt.claims', '', true);
  delete from public.checkins where person_id = o and state = 'help';
  delete from public.push_subscriptions where user_id in (m, v);
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', o, 'role', 'authenticated')::text, true);
  if exists (select public.checkin_unreached()) then raise exception 'FAIL unreached without a call for help'; end if;
  perform set_config('role', 'none', true);
  insert into public.checkins (kind, person_id, other_id, state, answered_at) values ('tell', o, m, 'help', now()), ('tell', o, v, 'help', now());
  insert into public.push_subscriptions (endpoint, user_id, p256dh, auth) values ('https://web.push.apple.com/' || v, v, 'k', 'a');
  perform set_config('role', 'authenticated', true);
  if array(select public.checkin_unreached()) <> array[m] then raise exception 'FAIL unreached: %', array(select public.checkin_unreached()); end if;
  -- The others learn nothing from it.
  foreach who in array array[m, v, x] loop
    perform set_config('request.jwt.claims', json_build_object('sub', who, 'role', 'authenticated')::text, true);
    if exists (select public.checkin_unreached()) then raise exception 'FAIL unreached told to someone else'; end if;
  end loop;
  perform set_config('role', 'none', true);
  update public.push_subscriptions set refused_at = now() where user_id = v;
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', o, 'role', 'authenticated')::text, true);
  if (select count(*) from public.checkin_unreached()) <> 2 then raise exception 'FAIL a refused device counts as reached'; end if;
  perform set_config('role', 'none', true);
  update public.checkins set answered_at = now() - interval '25 hours' where person_id = o and state = 'help';
  perform set_config('role', 'authenticated', true);
  if exists (select public.checkin_unreached()) then raise exception 'FAIL unreached for an old call'; end if;
  if has_function_privilege('anon', 'public.checkin_unreached()', 'execute') then raise exception 'FAIL anon'; end if;
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', json_build_object('sub', m, 'role', 'authenticated')::text, true);
  ok := ok + 6;

  /* ---------- Export, leaving, withdrawing, deleting ---------- */
  perform set_config('role', 'authenticated', true);
  j := public.export_stored();
  if not (j ? 'checkins' and j ? 'checkin_mutes' and j ? 'checkin_helpers' and j ? 'no_device_since' and j ? 'messages' and j ? 'account') then
    raise exception 'FAIL export: a later migration wrote export_stored without these? %', array(select jsonb_object_keys(j));
  end if;
  -- Everything the export held before is still there, unchanged, whichever migrations came first.
  perform set_config('role', 'none', true);
  if not (j - 'exportedAt' @> public.export_stored_before_checkins() - 'exportedAt') or (select count(*) from jsonb_object_keys(public.export_stored_before_checkins())) < 10 then
    raise exception 'FAIL export lost keys: %', array(select jsonb_object_keys(public.export_stored_before_checkins()) except select jsonb_object_keys(j));
  end if;
  perform set_config('role', 'authenticated', true);
  if jsonb_array_length(j -> 'checkins') = 0 or j -> 'checkin_mutes' <> jsonb_build_array(o) then raise exception 'FAIL export is empty'; end if;
  ok := ok + 3;

  -- The one who leaves: nothing stays between them, the rest does.
  perform set_config('request.jwt.claims', json_build_object('sub', m, 'role', 'authenticated')::text, true);
  delete from public.shares where owner_id = o and member_id = m;
  perform set_config('role', 'none', true);
  if exists (select 1 from public.checkins where m in (person_id, other_id)) or exists (select 1 from public.checkin_mutes where user_id = m)
     or exists (select 1 from public.checkin_helpers where member_id = m) then raise exception 'FAIL something stays after leaving'; end if;
  if not exists (select 1 from public.checkins where person_id = o and other_id = v) then raise exception 'FAIL others lost theirs'; end if;
  -- With a share the other way, it stays.
  insert into public.shares (owner_id, member_id, role, scopes) values (v, o, 'viewer', '{stock}');
  delete from public.shares where owner_id = o and member_id = v;
  if not exists (select 1 from public.checkins where person_id = o and other_id = v) then raise exception 'FAIL still linked, but gone'; end if;
  ok := ok + 3;

  -- "Ne plus stocker en ligne": what I said of myself goes; what I asked others stays.
  insert into public.checkins (kind, person_id, other_id) values ('ask', v, o);
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', o, 'role', 'authenticated')::text, true);
  if (public.consent_state() ->> 'stored') <> 'true' then raise exception 'FAIL stored not said'; end if;
  j := public.consent_withdraw(1);
  if (j ->> 'stored') <> 'false' or (j ->> 'given') <> 'false' then raise exception 'FAIL withdrawn: %', j; end if;
  select count(*) into n from public.checkins where person_id = o;
  if n <> 0 then raise exception 'FAIL answers kept after withdrawing'; end if;
  select count(*) into n from public.checkins where person_id = v and other_id = o;
  if n <> 1 then raise exception 'FAIL a question to someone else went'; end if;
  perform set_config('role', 'none', true);
  delete from auth.users where id = o;
  if exists (select 1 from public.checkins where o in (person_id, other_id)) or exists (select 1 from public.push_silence where user_id = o) then raise exception 'FAIL left after the account'; end if;
  ok := ok + 5;

  /* ---------- Signed out, and test accounts ---------- */
  perform set_config('role', 'anon', true);
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  foreach t in array array['select count(*) from public.checkins', 'select count(*) from public.checkin_mutes', 'select count(*) from public.checkin_helpers', 'select count(*) from public.push_silence',
      'select count(*) from public.circle_silent()', 'select 1 where public.checkin_ask(gen_random_uuid()) is null', 'select public.checkin_tell(''{}'')', 'select 1 where public.checkin_answer(gen_random_uuid(), ''ok'') is null'] loop
    begin
      execute t into n;
      raise exception 'FAIL signed out: %', t;
    exception when insufficient_privilege then ok := ok + 1;
    end;
  end loop;
  perform set_config('role', 'none', true);
  if not public.is_dev_database() then
    insert into public.shares (owner_id, member_id, role, scopes) values (v, m, 'viewer', '{reminders}');
    insert into public.checkins (kind, person_id, other_id) values ('ask', m, v);
    insert into public.account_flags (user_id, dev) values (m, true);
    perform set_config('role', 'authenticated', true);
    perform set_config('request.jwt.claims', json_build_object('sub', v, 'role', 'authenticated')::text, true);
    select count(*) into n from public.checkins where person_id = m;
    if n <> 0 then raise exception 'FAIL a test account shows'; end if;
    begin
      perform public.checkin_ask(m);
      raise exception 'FAIL asked a test account';
    exception when insufficient_privilege then ok := ok + 1;
    end;
    perform set_config('request.jwt.claims', json_build_object('sub', m, 'role', 'authenticated')::text, true);
    if exists (select public.circle_silent()) then raise exception 'FAIL a test account reads who is silent'; end if;
    ok := ok + 2;
  end if;

  perform set_config('role', 'none', true);
  raise exception 'ALL_OK % checks', ok;
end;
$$;
