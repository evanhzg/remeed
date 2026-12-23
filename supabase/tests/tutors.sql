-- Meed Tutors and Meedlings: every rule, allowed and denied. Run after 20270106000000_tutors.sql (SQL
-- editor, or the Management API's database/query). Everything runs in one block that ends with an
-- exception, so nothing it creates is kept: the expected result is the error "ALL_OK …". Any other error
-- names the failed check. Two people at the same moment: supabase/tests/tutors_race.sh.
do $$
declare
  t1 uuid := gen_random_uuid();  -- a tutor
  t2 uuid := gen_random_uuid();  -- another
  t3 uuid := gen_random_uuid();  -- a third
  kid uuid := gen_random_uuid();  -- 8, account made by t1
  teen uuid := gen_random_uuid(); -- 16, had remeed already
  kid2 uuid := gen_random_uuid(); -- 11, had remeed already
  x uuid := gen_random_uuid();   -- nobody to them
  dev uuid := gen_random_uuid(); -- a test account
  d date;
  r jsonb; a jsonb; was jsonb; v text; w text; n int; i int;
  ok int := 0;
  born8 date; born16 date; born11 date;
  today date := public.today_fr();
begin
  execute $f$ create function pg_temp.be(u uuid) returns void language sql as $b$
    select set_config('request.jwt.claims', case when u is null then '' else json_build_object('sub', u, 'role', 'authenticated')::text end, true),
      set_config('role', case when u is null then 'postgres' else 'authenticated' end, true) $b$ $f$;
  -- Runs p_sql, which must fail with exactly p_want.
  execute $f$ create function pg_temp.no(p_sql text, p_want text) returns void language plpgsql as $b$
    begin
      begin execute p_sql; exception when others then
        if sqlerrm like p_want then return; end if;
        raise exception 'FAIL % -> % (wanted %)', p_sql, sqlerrm, p_want;
      end;
      raise exception 'FAIL allowed: %', p_sql;
    end $b$ $f$;
  execute $f$ create function pg_temp.err(p jsonb, p_want text) returns void language plpgsql as $b$
    begin if p ->> 'error' is distinct from p_want then raise exception 'FAIL got % (wanted %)', p, p_want; end if; end $b$ $f$;
  execute 'grant execute on function pg_temp.be(uuid), pg_temp.no(text, text), pg_temp.err(jsonb, text) to authenticated, service_role';
  execute format('grant usage on schema %I to authenticated, service_role', (select nspname from pg_namespace where oid = pg_my_temp_schema()));

  delete from public.app_config where key in ('env', 'tutors'); -- as on production, wherever this runs
  insert into auth.users (id, email) select u, u || '@test.invalid' from unnest(array[t1, t2, t3, kid, teen, kid2, x, dev]) u;
  insert into public.profiles (user_id, name) values (t1, 'Alex'), (t2, 'Sacha'), (t3, 'Lou'), (teen, 'Noa'), (kid2, 'Max'), (x, 'Xan'), (dev, 'Dev');
  insert into public.consents (user_id, version, given) values (t1, 1, true), (x, 1, true), (teen, 1, true), (kid2, 1, true);
  insert into public.records (user_id, store, id, data, updated_at) values
    (teen, 'reminder', 'r', '{"id":"r"}', now()), (teen, 'track', 'k', '{"id":"k"}', now()), (teen, 'item', 'p', '{"id":"p","private":true}', now()),
    (kid2, 'reminder', 'r', '{"id":"r"}', now());
  -- Shares from before: x is in the teen's circle, t1 already helps the teen a little, the teen is in x's.
  insert into public.shares (owner_id, member_id, role, scopes, notify) values
    (teen, x, 'viewer', '{reminders}', '{}'), (teen, t1, 'viewer', '{reminders,stock}', '{stock}'), (x, teen, 'editor', '{lists}', '{}');
  born8 := (today - interval '8 years 40 days')::date;
  born16 := (today - interval '16 years 40 days')::date;
  born11 := (today - interval '11 years 40 days')::date;

  /* ---------- Ages ---------- */
  for d, n, v in select * from (values
    ('2010-06-15'::date, 18, '2028-06-15'), ('2008-02-29', 18, '2026-03-01'), ('2008-02-29', 15, '2023-03-01'),
    ('2008-02-29', 16, '2024-02-29'), ('2012-02-28', 18, '2030-02-28'), ('2010-12-31', 18, '2028-12-31')) q loop
    if public.birthday_at(d, n) <> v::date then raise exception 'FAIL % at %: %', d, n, public.birthday_at(d, n); end if;
    ok := ok + 1;
  end loop;
  for d, v, n, w in select b, day, age, band from (values
    ('2010-06-15'::date, '2025-06-14', 14, 'child'), ('2010-06-15', '2025-06-15', 15, 'teen'),
    ('2010-06-15', '2028-06-14', 17, 'teen'), ('2010-06-15', '2028-06-15', 18, 'adult'), ('2010-06-15', '2028-06-16', 18, 'adult'),
    ('2008-02-29', '2023-02-28', 14, 'child'), ('2008-02-29', '2023-03-01', 15, 'teen'),
    ('2008-02-29', '2026-02-28', 17, 'teen'), ('2008-02-29', '2026-03-01', 18, 'adult'),
    ('2008-02-29', '2024-02-28', 15, 'teen'), ('2008-02-29', '2024-02-29', 16, 'teen'), ('2024-02-29', '2024-02-29', 0, 'child')) q(b, day, age, band) loop
    if public.age_on(d, v::date) <> n or public.age_band(d, v::date) <> w then
      raise exception 'FAIL born % on %: % %', d, v, public.age_on(d, v::date), public.age_band(d, v::date); end if;
    ok := ok + 1;
  end loop;
  -- Midnight in France, in summer and in winter.
  if public.tutors_end('2010-07-14') <> '2028-07-13T22:00:00Z' or public.tutors_end('2010-01-14') <> '2028-01-13T23:00:00Z'
    or public.tutors_end('2008-02-29') <> '2026-02-28T23:00:00Z' then raise exception 'FAIL the hour it ends'; end if;
  ok := ok + 1;

  /* ---------- Closed: as if it did not exist ---------- */
  if public.tutors_open() then raise exception 'FAIL open by default'; end if;
  foreach v in array array['{"open": false}', '{"open": "true"}', '{}', '[]', '1'] loop
    insert into public.app_config (key, value) values ('tutors', v::jsonb) on conflict (key) do update set value = excluded.value;
    if public.tutors_open() then raise exception 'FAIL open with %', v; end if;
  end loop;
  delete from public.app_config where key = 'tutors';
  perform pg_temp.err(public.meedling_create(t1, kid, 'Léa', born8, '{}', 1, 1), 'closed');
  perform pg_temp.no(format('insert into public.minors (user_id, birth, made) values (%L, %L, ''new'')', kid, born8), 'closed');
  if public.meedling_open('AAAAAAAAAA') is not null or public.tutor_code_peek('AAAAAAAAAA') is not null then raise exception 'FAIL a code while closed'; end if;
  perform pg_temp.be(t1);
  if public.tutors_state() <> '{"open":false}' then raise exception 'FAIL state while closed: %', public.tutors_state(); end if;
  perform pg_temp.err(public.child_link_start(born11, 1, 1), 'closed');
  perform pg_temp.err(public.tutor_code_accept('AAAAAAAAAA', 1), 'closed');
  perform pg_temp.err(public.minor_age(born8), 'closed');
  perform pg_temp.err(public.tutor_code_confirm(gen_random_uuid(), '000000'), 'closed');
  perform pg_temp.err(public.tutor_invite(kid, false), 'closed');
  perform pg_temp.err(public.meedling_code(kid, true), 'closed');
  perform pg_temp.err(public.tutor_leave(kid), 'closed');
  perform pg_temp.err(public.minor_consent(kid, true, 1, 1), 'closed');
  perform pg_temp.err(public.minor_own_yes(1), 'closed');
  perform pg_temp.err(public.minor_delete_ask(kid), 'closed');
  perform pg_temp.err(public.minor_delete_cancel(kid), 'closed');
  perform pg_temp.err(public.minor_delete_confirm(kid, 'x'), 'closed');
  perform pg_temp.err(public.adult_answer(t2, true), 'closed');
  perform pg_temp.be(null);
  ok := ok + 20;
  -- On the dev database it is open without a row.
  insert into public.app_config (key, value) values ('env', '{"dev": true}');
  if not public.tutors_open() then raise exception 'FAIL closed on dev'; end if;
  delete from public.app_config where key = 'env';
  insert into public.app_config (key, value) values ('tutors', '{"open": true}');
  if not public.tutors_open() then raise exception 'FAIL still closed'; end if;
  ok := ok + 2;

  /* ---------- Nothing directly, nothing signed out ---------- */
  foreach v in array array['minors', 'guardianships', 'tutor_statements', 'tutor_codes', 'tutor_tries', 'tutor_news'] loop
    perform pg_temp.be(t1);
    perform pg_temp.no('select 1 from public.' || v, 'permission denied%');
    perform pg_temp.no('delete from public.' || v, 'permission denied%');
    perform pg_temp.be(null);
    if has_table_privilege('anon', 'public.' || v, 'select') or has_table_privilege('service_role', 'public.' || v, 'select, insert, update, delete') then raise exception 'FAIL % reachable', v; end if;
    ok := ok + 3;
  end loop;
  -- Internal functions, by name: none for a signed-in person, and none at all signed out.
  for v in select p.oid::regprocedure::text from pg_proc p join pg_namespace s on s.oid = p.pronamespace
    where s.nspname = 'public' and p.proname in ('minor_band', 'is_minor', 'tutor_of', 'tutor_me', 'tutor_lock', 'tutor_tell', 'tutor_share_held', 'ended_shares',
      'tutor_new_code', 'tutor_code_hash', 'tutor_name', 'tutor_code_make', 'tutor_code_peek', 'tutor_add', 'meedling_may_create', 'meedling_create', 'meedling_open',
      'minor_delete_from', 'account_delete_check', 'tutor_consent_view', 'tutor_people', 'tutor_delete_view', 'tutor_news_due', 'export_stored_before_tutors') loop
    if has_function_privilege('authenticated', v, 'execute') or has_function_privilege('anon', v, 'execute') then raise exception 'FAIL % callable', v; end if;
    ok := ok + 1;
  end loop;
  for v in select p.oid::regprocedure::text from pg_proc p join pg_namespace s on s.oid = p.pronamespace
    where s.nspname = 'public' and p.proname in ('meedling_code', 'child_link_start', 'tutor_invite', 'tutor_code_accept', 'tutor_code_confirm', 'tutor_code_state', 'tutor_code_cancel',
      'tutor_leave', 'minor_consent', 'minor_own_yes', 'minor_delete_ask', 'minor_delete_cancel', 'minor_delete_confirm', 'adult_answer', 'tutors_state', 'minor_age', 'export_stored', 'share_open', 'tutor_share_mine') loop
    if has_function_privilege('anon', v, 'execute') or not has_function_privilege('authenticated', v, 'execute') then raise exception 'FAIL % rights', v; end if;
    ok := ok + 1;
  end loop;

  /* ---------- a. A new Meedling ---------- */
  delete from public.profiles where user_id = t1;
  perform pg_temp.err(public.meedling_create(t1, kid, 'Léa', born8, '{}', 1, 1), 'name');                      -- the child must know who
  insert into public.profiles (user_id, name) values (t1, 'Alex');
  perform pg_temp.err(public.meedling_create(t1, kid, 'Léa', born8, '{diabetes}', 1, null), 'consent');       -- under 15 without a tutor's yes
  perform pg_temp.err(public.meedling_create(t1, kid, 'Léa', born8, '{diabetes}', null, 1), 'form');           -- without the declaration
  perform pg_temp.err(public.meedling_create(t1, kid, '  ', born8, '{}', 1, 1), 'form');
  perform pg_temp.err(public.meedling_create(t1, kid, 'Léa', null, '{}', 1, 1), 'age');
  perform pg_temp.err(public.meedling_create(t1, kid, 'Léa', today + 1, '{}', 1, 1), 'age');
  perform pg_temp.err(public.meedling_create(t1, kid, 'Léa', (today - interval '18 years')::date, '{}', 1, 1), 'age');
  perform pg_temp.err(public.meedling_create(t1, teen, 'Noa', born16, '{}', 1, 1), 'form');                    -- an account that already lives
  r := public.meedling_create(t1, kid, ' Léa ', born8, '{diabetes,asthma,"DROP TABLE"}', 3, 1);
  if r ->> 'minor' <> kid::text or r ->> 'code' !~ '^[0-9A-HJKMNP-TV-Z]{10}$' or (r ->> 'expires_at')::timestamptz <> now() + interval '10 minutes' then raise exception 'FAIL create %', r; end if;
  if (select follow from public.minors where user_id = kid) <> '{asthma,diabetes}' then raise exception 'FAIL what to follow'; end if;
  if not exists (select 1 from public.consents where user_id = kid and given and version = 1 and given_by = t1 and given_text = 3) then raise exception 'FAIL consent by the tutor'; end if;
  if not exists (select 1 from public.tutor_statements where minor_id = kid and by_id = t1 and kind = 'authority' and version = 3) then raise exception 'FAIL declaration'; end if;
  if not exists (select 1 from public.shares where owner_id = kid and member_id = t1 and role = 'editor' and cardinality(scopes) = 5 and ends_at = public.tutors_end(born8)) then raise exception 'FAIL share'; end if;
  if not public.is_minor(kid) or public.is_minor(t1) or public.is_minor(x) then raise exception 'FAIL is_minor'; end if;
  -- With the instant connection (20270103000000_connect.sql): found and asking only between adults.
  if to_regprocedure('public.connect_open_to(uuid,uuid)') is not null then
    execute 'select not public.connect_open_to($1, $2) and not public.connect_open_to($2, $1) and public.connect_open_to($1, $3)' into v using x, kid, t1;
    if v <> 'true' then raise exception 'FAIL a minor by instant connection'; end if;
  end if;
  if exists (select 1 from public.tutor_codes where hash like '%' || (r ->> 'code') || '%') then raise exception 'FAIL the code is kept'; end if;
  perform pg_temp.no(format('update public.tutor_statements set version = 9 where minor_id = %L', kid), '%append-only');
  perform pg_temp.no(format('delete from public.tutor_statements where minor_id = %L', kid), '%append-only');
  ok := ok + 17;

  -- The code: once, 10 minutes, typed any way.
  if public.tutor_code_peek(lower(left(r ->> 'code', 5) || '-' || right(r ->> 'code', 5))) ->> 'minor' <> 'Léa' then raise exception 'FAIL typed with a dash'; end if;
  if public.meedling_open('0000000000') is not null or public.meedling_open('') is not null or public.meedling_open(null) is not null then raise exception 'FAIL a wrong code opens'; end if;
  update public.tutor_codes set expires_at = now() where minor_id = kid;
  if public.meedling_open(r ->> 'code') is not null then raise exception 'FAIL an old code opens'; end if;
  update public.tutor_codes set expires_at = now() + interval '1 minute' where minor_id = kid;
  a := public.meedling_open(r ->> 'code');
  if a ->> 'id' <> kid::text or a -> 'follow' <> '["asthma", "diabetes"]' or a ->> 'tutor' <> 'Alex' then raise exception 'FAIL open %', a; end if;
  if public.meedling_open(r ->> 'code') is not null then raise exception 'FAIL opened twice'; end if;
  if (select follow <> '{}' or opened_at is null from public.minors where user_id = kid) then raise exception 'FAIL what was followed is kept'; end if;
  ok := ok + 6;

  /* ---------- The child's side of the rules ---------- */
  perform pg_temp.be(kid);
  perform pg_temp.no(format('delete from public.shares where member_id = %L', t1), 'tutor_share');
  perform pg_temp.no(format('update public.shares set role = ''viewer'' where member_id = %L', t1), 'tutor_share');
  perform pg_temp.no(format('update public.shares set scopes = ''{lists}'' where member_id = %L', t1), 'tutor_share');
  perform pg_temp.no(format('update public.shares set ends_at = now() where member_id = %L', t1), 'permission denied%');
  perform pg_temp.no('select public.consent_withdraw(1)', 'tutor_needed');
  perform pg_temp.err(public.minor_own_yes(1), 'not_yours');
  perform pg_temp.no(format('insert into public.invites (code_hash, owner_id, role, scopes) values (%L, %L, ''viewer'', ''{lists}'')', repeat('a', 64), kid), 'minor_needs_tutor');
  perform pg_temp.err(public.tutor_leave(kid), 'not_tutor');
  perform pg_temp.err(public.meedling_code(kid, false), 'not_tutor');
  perform pg_temp.err(public.tutor_invite(kid, false), 'not_tutor');
  perform pg_temp.err(public.minor_consent(kid, false, 1, 1), 'not_tutor');
  perform pg_temp.err(public.minor_delete_ask(kid), 'not_tutor');
  perform pg_temp.err(public.minor_delete_confirm(kid, 'Léa'), 'not_tutor');
  perform pg_temp.err(public.child_link_start(born11, 1, 1), 'minor');  -- a minor is nobody's tutor
  r := public.tutors_state();
  if r #>> '{me,band}' <> 'child' or (r #>> '{me,age}')::int <> 8 or r #>> '{me,tutors,0,name}' <> 'Alex' or r #>> '{me,consent,by}' <> 'Alex' or r -> 'children' <> '[]' then raise exception 'FAIL what the child sees %', r; end if;
  if not (r -> 'news') @> '[{"kind":"joined","actor":"Alex"},{"kind":"opened"},{"kind":"consent_yes"}]' then raise exception 'FAIL nothing in secret %', r -> 'news'; end if;
  insert into public.records (user_id, store, id, data, updated_at) values (kid, 'reminder', 'r', '{"id":"r"}', now()), (kid, 'track', 'k', '{"id":"k"}', now());
  if (public.consent_state() ->> 'given')::boolean is not true then raise exception 'FAIL consent_state'; end if;
  perform pg_temp.be(null);
  if not exists (select 1 from public.shares where owner_id = kid and member_id = t1 and role = 'editor' and cardinality(scopes) = 5) then raise exception 'FAIL the share moved'; end if;
  ok := ok + 18;

  /* ---------- The tutor's side ---------- */
  perform pg_temp.be(t1);
  select count(*) into n from public.records where user_id = kid;
  if n <> 1 then raise exception 'FAIL the tutor reads % records', n; end if; -- never the check-ins
  update public.records set data = '{"id":"r","n":1}', updated_at = now() where user_id = kid and store = 'reminder';
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'FAIL the tutor changes nothing'; end if;
  update public.shares set notify = '{reminders}' where owner_id = kid;
  if (select notify from public.shares where owner_id = kid) <> '{reminders}' then raise exception 'FAIL their notifications'; end if;
  perform pg_temp.no(format('delete from public.shares where owner_id = %L', kid), 'tutor_share');
  perform pg_temp.err(public.tutor_leave(kid), 'last_tutor');
  perform pg_temp.be(null);
  perform pg_temp.no(format('delete from public.guardianships where minor_id = %L', kid), 'last_tutor');
  perform pg_temp.no(format('delete from auth.users where id = %L', t1), 'last_tutor');  -- by any way
  perform pg_temp.no(format('delete from auth.users where id = %L', kid), 'minor_delete'); -- nor the child, unasked
  if public.account_delete_check(t1, t1) ->> 'error' <> 'last_tutor' or public.account_delete_check(t1, t1) #>> '{children,0,name}' <> 'Léa' then raise exception 'FAIL warning'; end if;
  perform pg_temp.err(public.account_delete_check(kid, kid), 'minor');
  perform pg_temp.err(public.account_delete_check(t1, kid), 'confirm');
  perform pg_temp.err(public.account_delete_check(x, kid), 'confirm');
  if public.account_delete_check(x, x) is not null then raise exception 'FAIL anyone else'; end if;
  ok := ok + 13;

  -- A stranger learns and does nothing.
  perform pg_temp.be(x);
  if exists (select 1 from public.profiles where user_id = kid) or exists (select 1 from public.records where user_id = kid) then raise exception 'FAIL a stranger reads'; end if;
  if public.tutor_share_mine(kid, t1) then raise exception 'FAIL a stranger asks'; end if;
  perform pg_temp.err(public.tutor_invite(kid, false), 'not_tutor');
  perform pg_temp.err(public.meedling_code(kid, true), 'not_tutor');
  perform pg_temp.err(public.minor_consent(kid, false, 1, 1), 'not_tutor');
  perform pg_temp.err(public.minor_delete_ask(kid), 'not_tutor');
  perform pg_temp.err(public.minor_delete_cancel(kid), 'not_tutor');
  perform pg_temp.err(public.adult_answer(t1, true), 'not_yours');
  if public.tutors_state() - 'open' <> '{"me":null,"children":[],"news":[]}' then raise exception 'FAIL a stranger''s state'; end if;
  perform pg_temp.be(null);
  ok := ok + 9;

  /* ---------- A lost phone ---------- */
  insert into auth.sessions (id, user_id, created_at, updated_at) values (gen_random_uuid(), kid, now(), now());
  insert into public.push_subscriptions (endpoint, user_id, p256dh, auth, tz, lang) values ('https://web.push.apple.com/t', kid, 'p', 'a', 'Europe/Paris', 'fr');
  update auth.users set encrypted_password = 'x' where id = kid;
  perform pg_temp.be(t1);
  r := public.meedling_code(kid, false);
  perform pg_temp.be(null);
  if not exists (select 1 from auth.sessions where user_id = kid) then raise exception 'FAIL another phone signs this one out'; end if;
  perform pg_temp.be(t1);
  a := public.meedling_code(kid, true);
  perform pg_temp.be(null);
  if exists (select 1 from auth.sessions where user_id = kid) or exists (select 1 from public.push_subscriptions where user_id = kid)
    or (select encrypted_password from auth.users where id = kid) <> '' then raise exception 'FAIL the lost phone still opens it'; end if;
  if public.meedling_open(r ->> 'code') is not null then raise exception 'FAIL the code before still works'; end if;
  if public.meedling_open(a ->> 'code') is null then raise exception 'FAIL the new code'; end if;
  if not exists (select 1 from public.tutor_news where user_id = kid and kind = 'code_all' and actor_id = t1) then raise exception 'FAIL not told'; end if;
  ok := ok + 5;

  /* ---------- b. A child who already has remeed ---------- */
  perform pg_temp.be(t1);
  perform pg_temp.err(public.child_link_start((today - interval '18 years')::date, 1, 1), 'age');
  perform pg_temp.err(public.minor_age((today - interval '18 years')::date), 'age');
  perform pg_temp.err(public.minor_age(null), 'age');
  if public.minor_age(born16) <> '{"band":"teen","age":16}' then raise exception 'FAIL age asked'; end if;
  perform pg_temp.err(public.child_link_start(born11, 1, null), 'consent');
  perform pg_temp.err(public.child_link_start(born11, null, 1), 'form');
  r := public.child_link_start(born16, 4, null); -- 16: their own answer about storage
  perform pg_temp.err(public.tutor_code_accept(r ->> 'code', 1), 'self');
  perform pg_temp.err(public.tutor_code_confirm((r ->> 'id')::uuid, '000000'), 'expired'); -- nobody said yes yet
  perform pg_temp.be(null);
  if public.tutor_code_peek(r ->> 'code') ->> 'band' <> 'teen' or public.meedling_open(r ->> 'code') is not null then raise exception 'FAIL peek at a link'; end if;
  perform pg_temp.be(t2); -- a tutor's phone, not the child's: t2 is nobody's tutor yet, so make the kind of case that is refused
  perform pg_temp.be(kid);
  perform pg_temp.err(public.tutor_code_accept(r ->> 'code', 1), 'has_tutor');
  perform pg_temp.be(teen);
  a := public.tutor_code_accept(r ->> 'code', 2);
  if a ->> 'confirm' !~ '^\d{6}$' then raise exception 'FAIL accept %', a; end if;
  perform pg_temp.err(public.tutor_code_confirm((r ->> 'id')::uuid, a ->> 'confirm'), 'expired'); -- not theirs to confirm
  perform pg_temp.be(x);
  perform pg_temp.err(public.tutor_code_accept(r ->> 'code', 2), 'invalid'); -- taken
  perform pg_temp.err(public.tutor_code_confirm((r ->> 'id')::uuid, a ->> 'confirm'), 'expired');
  if public.tutor_code_state((r ->> 'id')::uuid) ->> 'status' <> 'over' then raise exception 'FAIL a stranger follows it'; end if;
  perform pg_temp.be(t1);
  if public.member_can(teen, 'diabetes', false) then raise exception 'FAIL opened before the 6 digits'; end if;
  if public.tutor_code_state((r ->> 'id')::uuid) - 'minor' <> '{"status":"taken","name":"Noa"}' then raise exception 'FAIL state %', public.tutor_code_state((r ->> 'id')::uuid); end if;
  ok := ok + 14;
  -- 5 tries, then it is over, even with the right digits.
  v := lpad((((a ->> 'confirm')::int + 1) % 1000000)::text, 6, '0');
  for i in 1..5 loop
    w := public.tutor_code_confirm((r ->> 'id')::uuid, v) ->> 'left';
    if w <> (5 - i)::text then raise exception 'FAIL try %: % left', i, w; end if;
  end loop;
  perform pg_temp.err(public.tutor_code_confirm((r ->> 'id')::uuid, a ->> 'confirm'), 'expired');
  -- Digits too old.
  r := public.child_link_start(born16, 4, null);
  perform pg_temp.be(teen);
  a := public.tutor_code_accept(r ->> 'code', 2);
  perform pg_temp.be(null);
  update public.tutor_codes set confirm_until = now() where id = (r ->> 'id')::uuid;
  perform pg_temp.be(t1);
  perform pg_temp.err(public.tutor_code_confirm((r ->> 'id')::uuid, a ->> 'confirm'), 'expired');
  -- And now for good.
  r := public.child_link_start(born16, 4, null);
  perform pg_temp.be(teen);
  a := public.tutor_code_accept(r ->> 'code', 2);
  perform pg_temp.be(t1);
  if not public.tutor_code_confirm((r ->> 'id')::uuid, a ->> 'confirm') ? 'ok' then raise exception 'FAIL link'; end if;
  perform pg_temp.err(public.tutor_code_confirm((r ->> 'id')::uuid, a ->> 'confirm'), 'expired');
  if not public.member_can(teen, 'diabetes', true) then raise exception 'FAIL the tutor sees nothing'; end if;
  select count(*) into n from public.records where user_id = teen;
  if n <> 1 then raise exception 'FAIL the tutor reads % of the teen''s records', n; end if; -- not the check-in, not the private item
  perform pg_temp.err(public.meedling_code(teen, true), 'own_sign_in');
  perform pg_temp.be(null);
  if (select notify from public.shares where owner_id = teen and member_id = t1) <> '{stock}' then raise exception 'FAIL what t1 had chosen'; end if;
  if (select count(*) from public.shares where owner_id = teen or member_id = teen) <> 3 then raise exception 'FAIL shares from before'; end if;
  if (select array_agg(kind || version order by kind) from public.tutor_statements where minor_id = teen) <> '{authority4,child_yes2}' then raise exception 'FAIL statements'; end if;
  if exists (select 1 from public.consents where user_id = teen and given_by is not null) then raise exception 'FAIL consent given for a teen'; end if;
  ok := ok + 11;
  -- Under 15: the tutor's consent is written too.
  perform pg_temp.be(t2);
  r := public.child_link_start(born11, 5, 1);
  perform pg_temp.be(kid2);
  a := public.tutor_code_accept(r ->> 'code', 2);
  perform pg_temp.be(t2);
  perform public.tutor_code_confirm((r ->> 'id')::uuid, a ->> 'confirm');
  perform pg_temp.be(null);
  if (select given_by from public.consents where user_id = kid2 order by id desc limit 1) is distinct from t2 then raise exception 'FAIL consent under 15'; end if;
  -- A tutor is not made a child, a child not a tutor.
  perform pg_temp.be(x);
  r := public.child_link_start(born11, 5, 1);
  perform pg_temp.be(t2);
  perform pg_temp.err(public.tutor_code_accept(r ->> 'code', 2), 'is_tutor');
  perform pg_temp.be(null);
  perform pg_temp.no(format('insert into public.guardianships (minor_id, tutor_id) values (%L, %L)', kid, teen), 'not_allowed');
  perform pg_temp.no(format('insert into public.guardianships (minor_id, tutor_id) values (%L, %L)', x, t1), '%');
  ok := ok + 4;

  /* ---------- Wrong codes are counted ---------- */
  perform pg_temp.be(t3);
  for i in 1..10 loop perform pg_temp.err(public.tutor_code_accept('ZZZZZZZZZ' || i, 1), 'invalid'); end loop;
  perform pg_temp.err(public.tutor_code_accept(r ->> 'code', 1), 'rate');
  perform pg_temp.be(null);
  delete from public.tutor_tries;
  ok := ok + 2;

  /* ---------- c. Another tutor ---------- */
  perform pg_temp.be(t1);
  r := public.tutor_invite(kid, false);
  perform pg_temp.be(teen);
  perform pg_temp.err(public.tutor_code_accept(r ->> 'code', 6), 'minor');
  perform pg_temp.be(t2);
  a := public.tutor_code_accept(r ->> 'code', 6);
  if public.member_can(kid, 'lists', false) then raise exception 'FAIL in before being confirmed'; end if;
  perform pg_temp.err(public.tutor_code_confirm((r ->> 'id')::uuid, a ->> 'confirm'), 'expired');
  perform pg_temp.be(t1);
  if public.tutor_code_confirm((r ->> 'id')::uuid, left(a ->> 'confirm', 3) || ' ' || right(a ->> 'confirm', 3)) ->> 'minor' <> kid::text then raise exception 'FAIL confirm'; end if;
  r := public.tutor_invite(kid, false);
  perform pg_temp.be(t2);
  if not public.member_can(kid, 'lists', true) then raise exception 'FAIL the second tutor'; end if;
  perform pg_temp.err(public.tutor_code_accept(r ->> 'code', 6), 'already');
  if not exists (select 1 from public.profiles where user_id = t1) then raise exception 'FAIL tutors see each other'; end if;
  -- One card per child, nothing mixed.
  a := public.tutors_state();
  if (select string_agg((c ->> 'name') || jsonb_array_length(c -> 'tutors'), ',' order by c ->> 'name') from jsonb_array_elements(a -> 'children') c) <> 'Léa2,Max1' then raise exception 'FAIL cards %', a -> 'children'; end if;
  if (a -> 'news')::text like '%Noa%' then raise exception 'FAIL news of another child'; end if;
  perform pg_temp.be(kid);
  if jsonb_array_length(public.tutors_state() #> '{me,tutors}') <> 2 or not (public.tutors_state() -> 'news') @> '[{"kind":"joined","actor":"Sacha","other":"Alex"}]' then raise exception 'FAIL the child isn''t told'; end if;
  perform pg_temp.be(null);
  if (select count(*) from jsonb_array_elements(public.tutor_news_due()) e where e ->> 'kind' = 'joined' and e ->> 'minor' = 'Léa' and e ->> 'actor' = 'Sacha' and e ->> 'user_id' in (kid::text, t1::text)) <> 2 then raise exception 'FAIL pushes %', public.tutor_news_due(); end if;
  -- 6 at most.
  for i in 1..4 loop
    v := gen_random_uuid()::text;
    insert into auth.users (id, email) values (v::uuid, v || '@test.invalid');
    perform public.tutor_add(kid, v::uuid, t1);
  end loop;
  perform pg_temp.be(t1);
  perform pg_temp.err(public.tutor_invite(kid, false), 'too_many');
  perform pg_temp.be(null);
  delete from auth.users where id in (select tutor_id from public.guardianships where minor_id = kid and tutor_id not in (t1, t2));
  if (select count(*) from public.guardianships where minor_id = kid) <> 2 or (select count(*) from public.shares where owner_id = kid) <> 2 then raise exception 'FAIL tutors who deleted their account'; end if;
  ok := ok + 13;

  /* ---------- Handing over, leaving ---------- */
  perform pg_temp.be(t2);
  r := public.tutor_invite(kid2, true); -- the only tutor of kid2
  perform pg_temp.be(t3);
  a := public.tutor_code_accept(r ->> 'code', 6);
  perform pg_temp.be(t2);
  if not public.tutor_code_confirm((r ->> 'id')::uuid, a ->> 'confirm') ? 'ok' then raise exception 'FAIL hand over'; end if;
  if public.member_can(kid2, 'reminders', false) then raise exception 'FAIL still in after handing over'; end if;
  perform pg_temp.err(public.tutor_leave(kid2), 'not_tutor');
  perform pg_temp.be(null);
  if (select array_agg(tutor_id) from public.guardianships where minor_id = kid2) <> array[t3] or exists (select 1 from public.shares where owner_id = kid2 and member_id = t2) then raise exception 'FAIL who is left'; end if;
  perform pg_temp.be(t2);
  if not public.tutor_leave(kid) ? 'ok' then raise exception 'FAIL leave'; end if;
  if exists (select 1 from public.records where user_id = kid) or exists (select 1 from public.shares where owner_id = kid) then raise exception 'FAIL reads after leaving'; end if;
  if (public.tutors_state() -> 'news')::text like '%Léa%' then raise exception 'FAIL news after leaving'; end if;
  perform pg_temp.be(t1);
  perform pg_temp.err(public.tutor_leave(kid), 'last_tutor');
  if not (public.tutors_state() -> 'news') @> '[{"kind":"left"}]' then raise exception 'FAIL left in silence'; end if;
  ok := ok + 10;

  /* ---------- Ordinary circles and a minor ---------- */
  perform pg_temp.be(null);
  insert into public.invites (code_hash, owner_id, role, scopes) values (repeat('b', 64), x, 'viewer', '{lists}'), (repeat('c', 64), t1, 'viewer', '{lists}');
  perform pg_temp.no(format('select public.claim_invite(%L, %L)', repeat('b', 64), kid), 'minor_needs_tutor');  -- a stranger's
  if (select used_at from public.invites where code_hash = repeat('b', 64)) is not null then raise exception 'FAIL the invitation was used'; end if;
  if public.claim_invite(repeat('c', 64), kid) is null then raise exception 'FAIL their own tutor''s circle'; end if;
  perform pg_temp.no(format('insert into public.shares (owner_id, member_id, role, scopes) values (%L, %L, ''viewer'', ''{lists}'')', kid, x), 'minor_needs_tutor');
  perform pg_temp.no(format('insert into public.shares (owner_id, member_id, role, scopes, ends_at) values (%L, %L, ''viewer'', ''{lists}'', now() + interval ''1 day'')', x, t2), 'closed');
  -- Someone in the teen's circle since before can still be removed by the teen, and leave.
  perform pg_temp.be(teen);
  delete from public.shares where member_id = x;
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'FAIL the teen''s own circle'; end if;
  perform pg_temp.be(null);
  -- On sale: tutors never wait for a plan; the others still do.
  update public.app_config set value = '{"selling": true}' where key = 'design';
  perform public.tutor_add(kid, t2, t1);
  if public.circle_room(kid) then raise exception 'FAIL room'; end if;
  ok := ok + 8;

  /* ---------- Storage online ---------- */
  perform pg_temp.be(t2);
  perform pg_temp.err(public.minor_consent(teen, false, 1, 1), 'not_tutor');
  perform pg_temp.err(public.minor_consent(kid, true, 0, 1), 'form');
  perform pg_temp.err(public.minor_consent(kid, false, 1, null), 'form');
  if not public.minor_consent(kid, false, 1, 7) ? 'ok' then raise exception 'FAIL a tutor withdraws'; end if;
  if auth.uid() <> t2 or coalesce(current_setting('remeed.given_by', true), '') <> '' then raise exception 'FAIL still someone else'; end if;
  perform pg_temp.be(null);
  if exists (select 1 from public.records where user_id = kid) then raise exception 'FAIL still stored'; end if;
  if (select (given, given_by, given_text)::text from public.consents where user_id = kid order by id desc limit 1) <> format('(f,%s,7)', t2) then raise exception 'FAIL the no'; end if;
  if (select count(*) from public.shares where owner_id = kid) <> 2 then raise exception 'FAIL the tutors went with it'; end if;
  if not exists (select 1 from public.records where user_id = teen) or not exists (select 1 from public.consents where user_id = t2 or user_id = t1) then raise exception 'FAIL someone else''s data'; end if;
  perform pg_temp.be(kid);
  perform pg_temp.no(format('insert into public.records (user_id, store, id, data, updated_at) values (%L, ''item'', ''i'', ''{"id":"i"}'', now())', kid), 'consent_required');
  perform pg_temp.no('select public.consent_give(1)', 'tutor_needed');
  perform pg_temp.be(t1);
  if not public.minor_consent(kid, true, 1, 7) ? 'ok' then raise exception 'FAIL a tutor agrees again'; end if;
  -- 16: their own answer, and the tutors are told.
  perform pg_temp.err(public.minor_consent(teen, false, 1, 1), 'own_answer');
  perform pg_temp.be(null);
  perform pg_temp.no(format('insert into public.consents (user_id, version, given, given_by, given_text) values (%L, 1, true, %L, 1)', teen, t1), 'own_answer');
  perform pg_temp.no(format('insert into public.consents (user_id, version, given, given_by, given_text) values (%L, 1, true, %L, 1)', x, t1), 'own_answer');
  perform pg_temp.no(format('insert into public.consents (user_id, version, given, given_by, given_text) values (%L, 1, true, %L, 1)', kid, x), 'not_allowed');
  perform pg_temp.be(teen);
  perform public.consent_withdraw(1);
  if (select count(*) from public.shares where owner_id = teen and member_id = t1) <> 1 then raise exception 'FAIL the teen''s tutor went'; end if;
  perform public.consent_give(1);
  perform pg_temp.be(t1);
  if not (public.tutors_state() -> 'news') @> '[{"kind":"consent_no","actor":"Noa"},{"kind":"consent_yes","actor":"Noa"}]' then raise exception 'FAIL not told of the teen''s answers'; end if;
  -- 15 today, with a tutor's yes: it holds, and the question waits for them.
  perform pg_temp.be(null);
  update public.minors set birth = (today - interval '15 years' + interval '1 day')::date where user_id = kid;
  if public.minor_band(kid) <> 'child' then raise exception 'FAIL the day before 15'; end if;
  update public.minors set birth = (today - interval '15 years')::date where user_id = kid;
  if public.minor_band(kid) <> 'teen' or not public.storage_allowed(kid) then raise exception 'FAIL the day of 15'; end if;
  perform pg_temp.be(kid);
  if (public.tutors_state() #>> '{me,consent,own_due}')::boolean is not true then raise exception 'FAIL not asked at 15'; end if;
  if not public.minor_own_yes(1) ? 'ok' then raise exception 'FAIL own yes'; end if;
  if (public.tutors_state() #>> '{me,consent,own_due}')::boolean or public.tutors_state() #>> '{me,consent,by}' is not null then raise exception 'FAIL their own yes'; end if;
  perform pg_temp.be(null);
  update public.minors set birth = born8 where user_id = kid;
  ok := ok + 22;

  /* ---------- Deleting a Meedling's account ---------- */
  perform pg_temp.be(t1);
  perform pg_temp.err(public.minor_delete_confirm(kid, 'Léa'), 'not_asked');
  r := public.minor_delete_ask(kid);
  if (r ->> 'from')::timestamptz <> now() + interval '3 days' then raise exception 'FAIL no time for the other tutor %', r; end if;
  perform pg_temp.err(public.minor_delete_confirm(kid, 'Léa'), 'too_soon');
  perform pg_temp.be(kid);
  if public.tutors_state() #>> '{me,deletion,by}' <> 'Alex' then raise exception 'FAIL the child isn''t told'; end if;
  perform pg_temp.be(t2);
  if public.tutors_state() #>> '{children,0,deletion,by}' is distinct from 'Alex' or not (public.tutors_state() -> 'news') @> '[{"kind":"delete_asked","actor":"Alex"}]' then raise exception 'FAIL the other tutor isn''t told'; end if;
  if not public.minor_delete_cancel(kid) ? 'ok' then raise exception 'FAIL cancel'; end if;
  perform pg_temp.be(t1);
  perform pg_temp.err(public.minor_delete_confirm(kid, 'Léa'), 'not_asked');
  perform public.minor_delete_ask(kid);
  perform pg_temp.be(null);
  update public.minors set delete_asked_at = now() - interval '31 days' where user_id = kid;
  perform pg_temp.be(t1);
  perform pg_temp.err(public.minor_delete_confirm(kid, 'Léa'), 'not_asked'); -- too long ago
  perform pg_temp.be(null);
  update public.minors set delete_asked_at = now() - interval '3 days' where user_id = kid;
  perform pg_temp.no(format('delete from auth.users where id = %L', kid), 'minor_delete');
  perform pg_temp.be(t1);
  perform pg_temp.err(public.minor_delete_confirm(kid, 'Lea'), 'name');
  if not public.minor_delete_confirm(kid, ' léa ') ? 'ok' then raise exception 'FAIL confirm'; end if;
  perform pg_temp.be(null);
  if public.account_delete_check(t1, kid) is not null then raise exception 'FAIL may delete'; end if;
  perform pg_temp.err(public.account_delete_check(x, kid), 'confirm');
  update public.minors set delete_confirmed_at = now() - interval '11 minutes' where user_id = kid;
  perform pg_temp.no(format('delete from auth.users where id = %L', kid), 'minor_delete'); -- a yes from long ago
  update public.minors set delete_confirmed_at = now() where user_id = kid;
  delete from auth.users where id = kid;
  if exists (select 1 from public.minors where user_id = kid) or exists (select 1 from public.shares where kid in (owner_id, member_id)) or exists (select 1 from public.tutor_statements where minor_id = kid) then raise exception 'FAIL something is left'; end if;
  if (select array_agg(kind || note) from public.tutor_news where minor_id = kid and user_id = t2) <> '{deletedLéa}' then raise exception 'FAIL the other tutor isn''t told it is gone'; end if;
  if not exists (select 1 from jsonb_array_elements(public.tutor_news_due()) e where e ->> 'kind' = 'deleted' and e ->> 'user_id' = t2::text and e ->> 'minor' = 'Léa') then raise exception 'FAIL no push'; end if;
  ok := ok + 16;

  /* ---------- 18 ---------- */
  update public.minors set birth = (today - interval '18 years' + interval '1 day')::date where user_id = teen; -- tomorrow
  if extract(month from today) = 2 and extract(day from today) >= 27 then
    update public.minors set birth = today - 6000 where user_id = teen; -- around 29 February the ages above say it
  end if;
  perform pg_temp.be(t1);
  if not public.member_can(teen, 'reminders', true) or not exists (select 1 from public.shares where owner_id = teen) then raise exception 'FAIL over a day early'; end if;
  perform pg_temp.be(null);
  update public.minors set birth = (today - interval '18 years')::date where user_id = teen; -- today
  if (select ends_at from public.shares where owner_id = teen and member_id = t1) > now() then raise exception 'FAIL the end'; end if;
  if public.is_minor(teen) or public.minor_band(teen) <> 'adult' then raise exception 'FAIL still a minor'; end if;
  -- With the check-ins (20270105000000_circle_reliable.sql): not linked to a former tutor, still to a friend.
  if to_regprocedure('public.checkin_link(uuid,uuid)') is not null then
    perform pg_temp.no(format('select public.checkin_link(%L, %L)', t1, teen), 'not_linked');
    execute format('select public.checkin_link(%L, %L)', x, teen);
    perform pg_temp.be(t1);
    execute 'select exists (select 1 from public.circle_silent() s (id) where s.id = $1)' into v using teen;
    if v::boolean then raise exception 'FAIL a former tutor told of a silent phone'; end if;
    perform pg_temp.be(null);
  end if;
  if (select count(*) from public.ended_shares() where owner_id = teen and member_id = t1) <> 1 then raise exception 'FAIL the notifications go on'; end if;
  perform pg_temp.be(t1);
  if public.member_can(teen, 'reminders', false) or public.circle_can(teen, 'reminders') then raise exception 'FAIL still sees'; end if;
  if exists (select 1 from public.records where user_id = teen) or exists (select 1 from public.shares where owner_id = teen) then raise exception 'FAIL still reads'; end if;
  if exists (select 1 from public.profiles where user_id = teen) then raise exception 'FAIL the name'; end if;
  if (public.tutors_state())::text like '%Noa%' then raise exception 'FAIL still a card'; end if;
  perform public.mark_seen(teen, '{reminders}');
  perform pg_temp.err(public.tutor_invite(teen, false), 'not_tutor');
  perform pg_temp.err(public.minor_delete_ask(teen), 'not_tutor');
  perform pg_temp.err(public.tutor_leave(teen), 'not_tutor');
  perform pg_temp.be(null);
  if exists (select 1 from public.share_views where owner_id = teen) then raise exception 'FAIL a visit after the end'; end if;
  if public.account_delete_check(teen, teen) is not null then raise exception 'FAIL an adult deletes their account'; end if;
  perform pg_temp.be(teen);
  r := public.tutors_state();
  if r #>> '{me,band}' <> 'adult' or r #>> '{me,tutors,0,name}' <> 'Alex' then raise exception 'FAIL what the adult is asked %', r; end if;
  perform pg_temp.err(public.adult_answer(t2, true), 'not_yours');
  if not public.adult_answer(t1, true) ? 'ok' then raise exception 'FAIL keep'; end if;
  if public.tutors_state() -> 'me' <> 'null' then raise exception 'FAIL still marked'; end if;
  perform pg_temp.be(t1);
  if not public.member_can(teen, 'reminders', true) then raise exception 'FAIL kept but shut'; end if;
  perform pg_temp.be(teen);
  update public.shares set scopes = '{lists}', role = 'viewer' where member_id = t1; -- like anyone in their circle
  delete from public.shares where member_id = t1;
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'FAIL an ordinary share again'; end if;
  perform pg_temp.be(null);
  if exists (select 1 from public.minors where user_id = teen) then raise exception 'FAIL still a minor''s row'; end if;
  ok := ok + 20;
  -- Not kept; and an ordinary invitation later starts afresh, over the ended share.
  update public.minors set birth = (today - interval '18 years')::date where user_id = kid2;
  update public.app_config set value = '{"selling": false}' where key = 'design';
  insert into public.invites (code_hash, owner_id, role, scopes) values (repeat('d', 64), kid2, 'viewer', '{lists}');
  perform public.claim_invite(repeat('d', 64), t3);
  if (select (role, scopes, ends_at)::text from public.shares where owner_id = kid2 and member_id = t3) <> '(viewer,{lists},)' then raise exception 'FAIL afresh'; end if;
  perform pg_temp.be(kid2);
  if not public.adult_answer(t3, false) ? 'ok' then raise exception 'FAIL say no'; end if;
  if exists (select 1 from public.shares where member_id = t3) then raise exception 'FAIL not kept'; end if;
  perform pg_temp.be(null);
  ok := ok + 2;

  /* ---------- Test accounts, the export, and closing again ---------- */
  perform public.set_dev(dev || '@test.invalid');
  if public.meedling_may_create(dev) <> 'closed' then raise exception 'FAIL a test account on production'; end if;
  perform pg_temp.be(dev);
  if public.tutors_state() <> '{"open":false}' then raise exception 'FAIL a test account asks'; end if;
  perform pg_temp.be(x);
  if public.export_stored() ? 'tutors' then raise exception 'FAIL export of anyone'; end if;
  perform pg_temp.be(null);
  kid := gen_random_uuid();
  insert into auth.users (id, email) values (kid, kid || '@test.invalid');
  r := public.meedling_create(t1, kid, 'Zoé', born8, '{}', 1, 1);
  insert into public.records (user_id, store, id, data, updated_at) values (kid, 'reminder', 'r', '{"id":"r"}', now());
  perform pg_temp.be(t1);
  -- Whatever was exported before this migration, by whichever one, still is.
  a := public.export_stored();
  perform set_config('role', 'postgres', true); -- still t1, but may call it
  was := public.export_stored_before_tutors();
  perform pg_temp.be(t1);
  if (a - 'tutors' - 'meeds') is distinct from was or not a ?& array['account', 'profile', 'consents', 'shares', 'invites', 'messages', 'payments'] then raise exception 'FAIL export: something was lost'; end if;
  a := a -> 'tutors';
  if jsonb_array_length(a -> 'guardianships') <> 1 or a::text like '%hash%' or jsonb_array_length(a -> 'consents_given_for') < 1 then raise exception 'FAIL export %', a; end if;
  perform pg_temp.be(null);
  delete from public.app_config where key = 'tutors';
  if public.is_minor(kid) or public.meedling_open(r ->> 'code') is not null or public.tutor_news_due() <> '[]' then raise exception 'FAIL closed again'; end if;
  if (select count(*) from public.ended_shares() where owner_id = kid) <> 1 then raise exception 'FAIL notifications while closed'; end if;
  perform pg_temp.be(t1);
  if exists (select 1 from public.records where user_id = kid) or exists (select 1 from public.shares where owner_id = kid) then raise exception 'FAIL a tutor reads while closed'; end if;
  perform pg_temp.be(null);
  insert into public.app_config (key, value) values ('tutors', '{"open": true}');
  perform pg_temp.be(t1);
  if not exists (select 1 from public.records where user_id = kid) then raise exception 'FAIL open again'; end if;
  perform pg_temp.be(null);
  ok := ok + 8;

  raise exception 'ALL_OK % checks', ok;
end;
$$;
