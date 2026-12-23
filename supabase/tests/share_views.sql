-- Who saw what: access rules. Run after 20261231000000_share_views.sql (SQL
-- editor or the Management API's database/query). Everything runs in one block
-- that ends with an exception, so nothing it creates is kept: the expected
-- result is the error "ALL_OK …". Any other error names the failed check.
do $$
declare
  o uuid := gen_random_uuid();   -- owner
  m uuid := gen_random_uuid();   -- member: reminders, stock
  v uuid := gen_random_uuid();   -- member: diabetes, reminders
  x uuid := gen_random_uuid();   -- stranger
  o2 uuid := gen_random_uuid();  -- another owner, who shares lists with m
  n int;
  t text;
  ts timestamptz;
  ok int := 0;
begin
  /* ---------- Setup (as the database owner) ---------- */
  insert into auth.users (id, email) values
    (o, o || '@test.invalid'), (m, m || '@test.invalid'), (v, v || '@test.invalid'), (x, x || '@test.invalid'), (o2, o2 || '@test.invalid');
  insert into public.shares (owner_id, member_id, role, scopes) values
    (o, m, 'viewer', '{reminders,stock}'),
    (o, v, 'viewer', '{diabetes,reminders}'),
    (o2, m, 'editor', '{lists}');

  perform set_config('role', 'authenticated', true);

  /* ---------- A member notes what they opened: only what is shared with them ---------- */
  perform set_config('request.jwt.claims', json_build_object('sub', m, 'role', 'authenticated')::text, true);
  perform public.mark_seen(o, '{reminders,diabetes,lists,nonsense,reminders}');
  select string_agg(scope, ',' order by scope) into t from public.share_views where owner_id = o and member_id = m;
  if t is distinct from 'reminders' then raise exception 'FAIL noted scopes: %', t; end if;
  select seen_at into ts from public.share_views where owner_id = o and member_id = m;
  if ts is distinct from now() then raise exception 'FAIL not the server''s time: %', ts; end if;
  select count(*) into n from public.share_views where owner_id = o2;
  if n <> 0 then raise exception 'FAIL lists of another owner noted through this one'; end if;
  perform public.mark_seen(o, '{}');
  perform public.mark_seen(o, null);
  perform public.mark_seen(o2, '{reminders,stock}');
  select count(*) into n from public.share_views;
  if n <> 1 then raise exception 'FAIL % rows after calls that note nothing', n; end if;
  ok := ok + 4;

  /* ---------- A stranger, and the owner themself, note nothing ---------- */
  perform set_config('request.jwt.claims', json_build_object('sub', x, 'role', 'authenticated')::text, true);
  perform public.mark_seen(o, '{diabetes,reminders,stock,lists,goals}');
  select count(*) into n from public.share_views;
  if n <> 0 then raise exception 'FAIL stranger reads % rows', n; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', o, 'role', 'authenticated')::text, true);
  perform public.mark_seen(o, '{diabetes,reminders,stock,lists,goals}');
  select string_agg(member_id::text || '/' || scope, ',') into t from public.share_views;
  if t is distinct from m::text || '/reminders' then raise exception 'FAIL owner reads or noted: %', t; end if;
  ok := ok + 2;

  /* ---------- Another member of the same owner sees only their own ---------- */
  perform set_config('request.jwt.claims', json_build_object('sub', v, 'role', 'authenticated')::text, true);
  select count(*) into n from public.share_views;
  if n <> 0 then raise exception 'FAIL another member reads % rows', n; end if;
  perform public.mark_seen(o, '{diabetes,reminders}');
  select count(*) into n from public.share_views where member_id = v;
  if n <> 2 then raise exception 'FAIL other member noted % rows', n; end if;
  select count(*) into n from public.share_views;
  if n <> 2 then raise exception 'FAIL other member reads someone else''s'; end if;
  ok := ok + 3;

  /* ---------- Nobody writes directly: not for someone else, not for oneself ---------- */
  perform set_config('request.jwt.claims', json_build_object('sub', m, 'role', 'authenticated')::text, true);
  begin
    insert into public.share_views (owner_id, member_id, scope) values (o, v, 'diabetes');
    raise exception 'FAIL forged another member';
  exception when insufficient_privilege then ok := ok + 1;
  end;
  begin
    insert into public.share_views (owner_id, member_id, scope) values (o, m, 'stock');
    raise exception 'FAIL wrote own row directly';
  exception when insufficient_privilege then ok := ok + 1;
  end;
  begin
    update public.share_views set seen_at = '2000-01-01' where owner_id = o;
    raise exception 'FAIL updated a time';
  exception when insufficient_privilege then ok := ok + 1;
  end;
  begin
    delete from public.share_views where owner_id = o;
    raise exception 'FAIL deleted a row';
  exception when insufficient_privilege then ok := ok + 1;
  end;
  perform set_config('request.jwt.claims', json_build_object('sub', o, 'role', 'authenticated')::text, true);
  begin
    delete from public.share_views where owner_id = o;
    raise exception 'FAIL owner deleted a row';
  exception when insufficient_privilege then ok := ok + 1;
  end;
  -- The owner sees both members; the owner of another circle sees nothing of it.
  select count(*) into n from public.share_views where owner_id = o;
  if n <> 3 then raise exception 'FAIL owner reads % rows', n; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', o2, 'role', 'authenticated')::text, true);
  select count(*) into n from public.share_views;
  if n <> 0 then raise exception 'FAIL other owner reads % rows', n; end if;
  ok := ok + 2;

  /* ---------- Signed out ---------- */
  perform set_config('role', 'anon', true);
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  begin
    perform public.mark_seen(o, '{reminders}');
    raise exception 'FAIL anon called mark_seen';
  exception when insufficient_privilege then ok := ok + 1;
  end;
  begin
    select count(*) into n from public.share_views;
    raise exception 'FAIL anon reads';
  exception when insufficient_privilege then ok := ok + 1;
  end;

  /* ---------- At most once every 5 minutes per scope ---------- */
  perform set_config('role', 'none', true);
  update public.share_views set seen_at = now() - interval '4 minutes' where owner_id = o and member_id = m;
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', m, 'role', 'authenticated')::text, true);
  perform public.mark_seen(o, '{reminders,stock}');
  select seen_at into ts from public.share_views where owner_id = o and member_id = m and scope = 'reminders';
  if ts is distinct from now() - interval '4 minutes' then raise exception 'FAIL written again within 5 minutes: %', ts; end if;
  -- A scope with no row yet is not held back by the others.
  select seen_at into ts from public.share_views where owner_id = o and member_id = m and scope = 'stock';
  if ts is distinct from now() then raise exception 'FAIL new scope held back: %', ts; end if;
  perform set_config('role', 'none', true);
  update public.share_views set seen_at = now() - interval '6 minutes' where owner_id = o and member_id = m and scope = 'reminders';
  perform set_config('role', 'authenticated', true);
  perform public.mark_seen(o, '{reminders}');
  select seen_at into ts from public.share_views where owner_id = o and member_id = m and scope = 'reminders';
  if ts is distinct from now() then raise exception 'FAIL not written after 5 minutes: %', ts; end if;
  ok := ok + 3;

  /* ---------- A scope withdrawn takes its row; shared again, it starts blank ---------- */
  perform set_config('request.jwt.claims', json_build_object('sub', o, 'role', 'authenticated')::text, true);
  update public.shares set scopes = '{reminders}' where owner_id = o and member_id = m;
  select string_agg(scope, ',' order by scope) into t from public.share_views where owner_id = o and member_id = m;
  if t is distinct from 'reminders' then raise exception 'FAIL after narrowing: %', t; end if;
  update public.shares set scopes = '{reminders,stock}' where owner_id = o and member_id = m;
  select count(*) into n from public.share_views where owner_id = o and member_id = m;
  if n <> 1 then raise exception 'FAIL a withdrawn row came back'; end if;
  select count(*) into n from public.share_views where owner_id = o and member_id = v;
  if n <> 2 then raise exception 'FAIL narrowing one share touched another'; end if;
  ok := ok + 3;
  -- Joining again with a new invite rewrites the share (claim_invite's upsert).
  perform set_config('role', 'none', true);
  insert into public.shares (owner_id, member_id, role, scopes) values (o, v, 'viewer', '{reminders}')
  on conflict (owner_id, member_id) do update set role = excluded.role, scopes = excluded.scopes;
  select string_agg(scope, ',') into t from public.share_views where owner_id = o and member_id = v;
  if t is distinct from 'reminders' then raise exception 'FAIL after a new invite: %', t; end if;
  ok := ok + 1;

  /* ---------- Revoked, left, or deleted: everything goes ---------- */
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', o, 'role', 'authenticated')::text, true);
  delete from public.shares where owner_id = o and member_id = m;
  select count(*) into n from public.share_views where member_id = m;
  if n <> 0 then raise exception 'FAIL % rows after revoking', n; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', m, 'role', 'authenticated')::text, true);
  perform public.mark_seen(o, '{reminders,stock}');
  select count(*) into n from public.share_views;
  if n <> 0 then raise exception 'FAIL revoked member noted again'; end if;
  perform public.mark_seen(o2, '{lists}');
  delete from public.shares where owner_id = o2 and member_id = m;
  select count(*) into n from public.share_views;
  if n <> 0 then raise exception 'FAIL % rows after leaving', n; end if;
  perform set_config('role', 'none', true);
  delete from auth.users where id = v;
  select count(*) into n from public.share_views where owner_id in (o, m, v, x, o2) or member_id in (o, m, v, x, o2);
  if n <> 0 then raise exception 'FAIL % rows after the account is gone', n; end if;
  ok := ok + 4;

  raise exception 'ALL_OK % checks', ok;
end;
$$;
