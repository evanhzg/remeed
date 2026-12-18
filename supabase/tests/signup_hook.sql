-- The sign-up hook: 20261229000000_signup_hook.sql. One block ending with an exception,
-- so nothing is kept: the expected result is the error "ALL_OK …".
do $$
declare
  ok int := 0;
  r jsonb;
begin
  if has_function_privilege('anon', 'public.before_user_created(jsonb)', 'execute')
     or has_function_privilege('authenticated', 'public.before_user_created(jsonb)', 'execute')
     or not has_function_privilege('supabase_auth_admin', 'public.before_user_created(jsonb)', 'execute') then
    raise exception 'FAIL hook callable by the app, or not by Supabase Auth';
  end if;
  ok := ok + 1;

  r := public.before_user_created('{"user": {"email": "a@test.invalid", "app_metadata": {"provider": "email"}}}');
  if r #>> '{error,message}' is distinct from 'email_signup_closed' or (r #>> '{error,http_code}')::int <> 403 then
    raise exception 'FAIL e-mail sign-up let through: %', r;
  end if;
  ok := ok + 1;

  r := public.before_user_created('{"user": {"email": "a@test.invalid", "app_metadata": {}}}');
  if r -> 'error' is null then raise exception 'FAIL sign-up without a provider let through'; end if;
  ok := ok + 1;

  r := public.before_user_created('{"user": {"email": "a@test.invalid", "app_metadata": {"provider": "email", "invited": true}}}');
  if r <> '{}'::jsonb then raise exception 'FAIL invitation sign-up refused: %', r; end if;
  ok := ok + 1;
  r := public.before_user_created('{"user": {"email": "a@test.invalid", "app_metadata": {"provider": "email"}, "user_metadata": {"invited": true}}}');
  if r -> 'error' is null then raise exception 'FAIL user_metadata taken for an invitation'; end if;
  ok := ok + 1;

  foreach r in array array['{"user": {"app_metadata": {"provider": "google"}}}', '{"user": {"app_metadata": {"provider": "facebook"}}}', '{"user": {"app_metadata": {"provider": "custom:simplelogin"}}}']::jsonb[] loop
    if public.before_user_created(r) <> '{}'::jsonb then raise exception 'FAIL provider refused: %', r; end if;
    ok := ok + 1;
  end loop;

  raise exception 'ALL_OK %', ok;
end $$;
