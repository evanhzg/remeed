-- Profile colours: 20261220010000_profile_color.sql (after 20261217000000_circle.sql).
-- Run in the SQL editor or the Management API's database/query. Everything runs in
-- one block that ends with an exception, so nothing it creates is kept: the
-- expected result is the error "ALL_OK …".
do $$
declare
  o uuid := gen_random_uuid();   -- owner
  m uuid := gen_random_uuid();   -- member of o's circle (goals)
  x uuid := gen_random_uuid();   -- stranger
  t text;
  n int;
  ok int := 0;
begin
  insert into auth.users (id, email) values
    (o, o || '@test.invalid'), (m, m || '@test.invalid'), (x, x || '@test.invalid');
  -- They agreed to be stored online (supabase/tests/consent.sql checks what happens without).
  insert into public.consents (user_id, version, given) select id, 1, true from auth.users where email like '%@test.invalid';
  insert into public.shares (owner_id, member_id, role, scopes) values (o, m, 'editor', '{goals}');
  insert into public.profiles (user_id, name) values (o, 'Owner'), (m, 'Member');

  perform set_config('role', 'authenticated', true);

  /* ---------- Own colour: set, change, clear ---------- */
  perform set_config('request.jwt.claims', json_build_object('sub', o, 'role', 'authenticated')::text, true);
  update public.profiles set color = '#4f7cdb' where user_id = o;
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'FAIL could not set own colour'; end if;
  select color into t from public.profiles where user_id = o;
  if t is distinct from '#4f7cdb' then raise exception 'FAIL own colour is %', t; end if;
  update public.profiles set color = null where user_id = o;
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'FAIL could not clear own colour'; end if;
  update public.profiles set color = '#4f7cdb' where user_id = o;
  ok := ok + 1;

  /* ---------- A new profile may carry its colour ---------- */
  perform set_config('request.jwt.claims', json_build_object('sub', x, 'role', 'authenticated')::text, true);
  insert into public.profiles (user_id, name, color) values (x, 'Stranger', '#d0704a');
  ok := ok + 1;

  /* ---------- The circle reads it, strangers do not ---------- */
  perform set_config('request.jwt.claims', json_build_object('sub', m, 'role', 'authenticated')::text, true);
  select color into t from public.profiles where user_id = o;
  if t is distinct from '#4f7cdb' then raise exception 'FAIL member reads the owner colour as %', t; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', x, 'role', 'authenticated')::text, true);
  select count(*) into n from public.profiles where user_id = o;
  if n <> 0 then raise exception 'FAIL stranger reads the owner profile'; end if;
  ok := ok + 2;

  /* ---------- Other people's colour cannot be changed ---------- */
  perform set_config('request.jwt.claims', json_build_object('sub', m, 'role', 'authenticated')::text, true);
  update public.profiles set color = '#000000' where user_id = o;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL a member changed the owner colour'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', x, 'role', 'authenticated')::text, true);
  update public.profiles set color = '#000000' where user_id = o;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL a stranger changed the owner colour'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', o, 'role', 'authenticated')::text, true);
  select color into t from public.profiles where user_id = o;
  if t is distinct from '#4f7cdb' then raise exception 'FAIL owner colour is now %', t; end if;
  -- Nor can a profile be created for someone else.
  perform set_config('request.jwt.claims', json_build_object('sub', x, 'role', 'authenticated')::text, true);
  begin
    insert into public.profiles (user_id, name, color) values (gen_random_uuid(), 'Fake', '#000000');
    raise exception 'FAIL created a profile for someone else';
  exception when insufficient_privilege or foreign_key_violation then ok := ok + 1;
  end;
  ok := ok + 2;

  /* ---------- Bad values are refused ---------- */
  perform set_config('request.jwt.claims', json_build_object('sub', o, 'role', 'authenticated')::text, true);
  foreach t in array array['red', '#fff', '#4F7CDB', '4f7cdb', '#4f7cd', '#4f7cdbb', '#gggggg', 'url(x)', ''] loop
    begin
      update public.profiles set color = t where user_id = o;
      raise exception 'FAIL accepted the colour "%"', t;
    exception when check_violation then ok := ok + 1;
    end;
  end loop;

  /* ---------- Only the colour was opened: other columns stay closed ---------- */
  begin
    update public.profiles set created_at = now() where user_id = o;
    raise exception 'FAIL created_at is writable';
  exception when insufficient_privilege then ok := ok + 1;
  end;

  /* ---------- Anonymous ---------- */
  perform set_config('role', 'anon', true);
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  begin
    update public.profiles set color = '#000000';
    raise exception 'FAIL anon updated a colour';
  exception when insufficient_privilege then ok := ok + 1;
  end;

  raise exception 'ALL_OK % checks', ok;
end;
$$;
