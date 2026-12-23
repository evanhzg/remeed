-- Relations in the circle: access rules. Run after 20270104000000_circle_relations.sql (SQL
-- editor or the Management API's database/query). Everything runs in one block
-- that ends with an exception, so nothing it creates is kept: the expected
-- result is the error "ALL_OK …". Any other error names the failed check.
do $$
declare
  o uuid := gen_random_uuid();   -- owner
  m uuid := gen_random_uuid();   -- member of o; o is also member of m
  v uuid := gen_random_uuid();   -- member of o only
  x uuid := gen_random_uuid();   -- stranger
  j uuid := gen_random_uuid();   -- joins with a named invitation
  k uuid := gen_random_uuid();   -- joins with an invitation made before, with no words
  h1 text := repeat('a', 64);
  h2 text := repeat('b', 64);
  n int;
  t text;
  u uuid;
  js jsonb;
  ok int := 0;
begin
  /* ---------- Setup (as the database owner) ---------- */
  insert into auth.users (id, email)
  select i, i || '@test.invalid' from unnest(array[o, m, v, x, j, k]) i;
  -- Sharing one's space needs one's agreement to online storage.
  insert into public.consents (user_id, version, given)
  select i, public.consent_min_version(), true from unnest(array[o, m]) i;
  insert into public.shares (owner_id, member_id, role, scopes) values
    (o, m, 'viewer', '{reminders}'),
    (m, o, 'viewer', '{stock}'),
    (o, v, 'editor', '{lists}');

  perform set_config('role', 'authenticated', true);

  /* ---------- Each side writes and reads its own words ---------- */
  perform set_config('request.jwt.claims', json_build_object('sub', o, 'role', 'authenticated')::text, true);
  insert into public.circle_relations (other_id, relation, nickname) values (m, 'child', '  Mimi  ');
  insert into public.circle_relations (user_id, other_id, relation, label) values (o, v, 'other', 'Voisin');
  select nickname, user_id into t, u from public.circle_relations where other_id = m;
  if t <> 'Mimi' or u <> o then raise exception 'FAIL saved: % %', t, u; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', m, 'role', 'authenticated')::text, true);
  select count(*) into n from public.circle_relations;
  if n <> 0 then raise exception 'FAIL the other person reads % words about them', n; end if;
  insert into public.circle_relations (other_id, relation) values (o, 'parent');
  select string_agg(relation, ',') into t from public.circle_relations;
  if t is distinct from 'parent' then raise exception 'FAIL member reads: %', t; end if;
  ok := ok + 3;

  /* ---------- An upsert changes the words, never whose they are ---------- */
  insert into public.circle_relations (user_id, other_id, relation, label, nickname) values (m, o, 'friend', null, 'Papa')
  on conflict (user_id, other_id) do update set user_id = excluded.user_id, other_id = excluded.other_id,
    relation = excluded.relation, label = excluded.label, nickname = excluded.nickname;
  update public.circle_relations set other_id = v, user_id = v where other_id = o;
  select other_id, user_id::text into u, t from public.circle_relations;
  if u <> o or t <> m::text then raise exception 'FAIL the key moved'; end if;
  ok := ok + 2;

  /* ---------- Only about someone linked to me, only in my name ---------- */
  begin
    insert into public.circle_relations (other_id, relation) values (v, 'friend');
    raise exception 'FAIL words about another member of the same owner';
  exception when insufficient_privilege then ok := ok + 1;
  end;
  begin
    insert into public.circle_relations (user_id, other_id, relation) values (o, m, 'friend');
    raise exception 'FAIL wrote in someone else''s name';
  exception when insufficient_privilege then ok := ok + 1;
  end;
  update public.circle_relations set nickname = 'pris' where user_id = o;
  delete from public.circle_relations where user_id = o;
  perform set_config('role', 'none', true);
  select count(*) into n from public.circle_relations where user_id = o and nickname is distinct from 'pris';
  if n <> 2 then raise exception 'FAIL someone else''s words changed or removed (%)', n; end if;
  ok := ok + 1;
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', x, 'role', 'authenticated')::text, true);
  begin
    insert into public.circle_relations (other_id, nickname) values (o, 'Inconnu');
    raise exception 'FAIL a stranger wrote';
  exception when insufficient_privilege then ok := ok + 1;
  end;
  select count(*) into n from public.circle_relations;
  if n <> 0 then raise exception 'FAIL stranger reads % rows', n; end if;
  ok := ok + 1;

  /* ---------- What the words may be ---------- */
  perform set_config('request.jwt.claims', json_build_object('sub', o, 'role', 'authenticated')::text, true);
  begin
    update public.circle_relations set relation = 'tutor' where other_id = m;
    raise exception 'FAIL tutor accepted';
  exception when check_violation then ok := ok + 1;
  end;
  begin
    update public.circle_relations set relation = 'other' where other_id = m;
    raise exception 'FAIL other without a word';
  exception when check_violation then ok := ok + 1;
  end;
  begin
    update public.circle_relations set label = 'Voisine' where other_id = m;
    raise exception 'FAIL a word with a listed relation';
  exception when check_violation then ok := ok + 1;
  end;
  begin
    update public.circle_relations set label = repeat('x', 31) where other_id = v;
    raise exception 'FAIL 31 characters';
  exception when check_violation then ok := ok + 1;
  end;
  begin
    update public.circle_relations set relation = null, nickname = null where other_id = m;
    raise exception 'FAIL an empty row';
  exception when check_violation then ok := ok + 1;
  end;

  /* ---------- The copy of what is online holds mine only, beside what it held ---------- */
  js := public.export_stored();
  if jsonb_array_length(js -> 'circle_relations') <> 2 or js -> 'circle_relations' @> '[{"other_id": null}]' then
    raise exception 'FAIL export: %', js -> 'circle_relations';
  end if;
  if not (js ? 'shares' and js ? 'invites' and js ? 'messages' and js ? 'account') then raise exception 'FAIL export lost keys'; end if;
  begin
    perform public.export_stored_before_relations();
    raise exception 'FAIL the inner export is open';
  exception when insufficient_privilege then ok := ok + 1;
  end;
  ok := ok + 2;

  /* ---------- Kept while one link remains, gone with the last, on both sides ---------- */
  delete from public.shares where owner_id = o and member_id = m;
  perform set_config('role', 'none', true);
  select count(*) into n from public.circle_relations where (user_id, other_id) in ((o, m), (m, o));
  if n <> 2 then raise exception 'FAIL gone while the other link remains (%)', n; end if;
  ok := ok + 1;
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', m, 'role', 'authenticated')::text, true);
  delete from public.shares where owner_id = m and member_id = o;
  perform set_config('role', 'none', true);
  select count(*) into n from public.circle_relations where user_id = m or other_id = m;
  if n <> 0 then raise exception 'FAIL % rows left after the last link', n; end if;
  select count(*) into n from public.circle_relations where user_id = o and other_id = v;
  if n <> 1 then raise exception 'FAIL another pair lost its words'; end if;
  ok := ok + 2;
  perform set_config('role', 'authenticated', true);
  begin
    insert into public.circle_relations (other_id, nickname) values (o, 'Encore');
    raise exception 'FAIL wrote after leaving';
  exception when insufficient_privilege then ok := ok + 1;
  end;

  /* ---------- On an invitation: named by its owner, given to them once accepted ---------- */
  perform set_config('request.jwt.claims', json_build_object('sub', o, 'role', 'authenticated')::text, true);
  insert into public.invites (code_hash, owner_id, role, scopes) values (h1, o, 'viewer', '{reminders}'), (h2, o, 'viewer', '{reminders}');
  update public.invites set nickname = 'Léa', relation = 'nurse' where code_hash = h1;
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'FAIL owner could not name the invitation'; end if;
  begin
    update public.invites set scopes = '{diabetes}' where code_hash = h1;
    raise exception 'FAIL changed what an invitation gives';
  exception when insufficient_privilege then ok := ok + 1;
  end;
  begin
    update public.invites set label = 'x' where code_hash = h1;
    raise exception 'FAIL a word with a listed relation on an invitation';
  exception when check_violation then ok := ok + 1;
  end;
  perform set_config('request.jwt.claims', json_build_object('sub', v, 'role', 'authenticated')::text, true);
  select count(*) into n from public.invites;
  if n <> 0 then raise exception 'FAIL another reads invitations'; end if;
  update public.invites set nickname = 'pris' where code_hash = h1;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL another named it'; end if;
  ok := ok + 3;
  -- Accepted, as the circle function does it.
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  if public.claim_invite(h1, j) is null or public.claim_invite(h2, k) is null then raise exception 'FAIL not accepted'; end if;
  select nickname || '/' || relation into t from public.circle_relations where user_id = o and other_id = j;
  if t is distinct from 'Léa/nurse' then raise exception 'FAIL words after accepting: %', t; end if;
  select count(*) into n from public.circle_relations where other_id = k or user_id in (j, k);
  if n <> 0 then raise exception 'FAIL % rows from an invitation without words, or for who joined', n; end if;
  select count(*) into n from public.shares where owner_id = o and member_id in (j, k);
  if n <> 2 then raise exception 'FAIL not in the circle'; end if;
  ok := ok + 3;
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', o, 'role', 'authenticated')::text, true);
  update public.invites set nickname = 'Trop tard' where code_hash = h1;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL renamed a used invitation'; end if;
  ok := ok + 1;

  /* ---------- Signed out ---------- */
  perform set_config('role', 'anon', true);
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  begin
    select count(*) into n from public.circle_relations;
    raise exception 'FAIL anon reads';
  exception when insufficient_privilege then ok := ok + 1;
  end;
  begin
    insert into public.circle_relations (user_id, other_id, nickname) values (o, v, 'anon');
    raise exception 'FAIL anon writes';
  exception when insufficient_privilege then ok := ok + 1;
  end;

  /* ---------- A test account stays on dev ---------- */
  perform set_config('role', 'none', true);
  delete from public.app_config where key = 'env';
  insert into public.account_flags (user_id, dev) values (v, true);
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', o, 'role', 'authenticated')::text, true);
  select count(*) into n from public.circle_relations where other_id = v;
  if n <> 0 then raise exception 'FAIL words about a test account show'; end if;
  ok := ok + 1;

  /* ---------- An account deleted takes its words with it ---------- */
  perform set_config('role', 'none', true);
  delete from auth.users where id in (j, v);
  select count(*) into n from public.circle_relations where user_id in (j, v) or other_id in (j, v);
  if n <> 0 then raise exception 'FAIL % rows after the account is gone', n; end if;
  ok := ok + 1;

  raise exception 'ALL_OK % checks', ok;
end;
$$;
