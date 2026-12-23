-- Push addresses (20261222000000_hardening.sql). Run after it. Nothing is kept:
-- the expected result is the error "ALL_OK …".
do $$
declare
  u uuid := gen_random_uuid();
  good text[] := array['https://fcm.googleapis.com/fcm/send/x', 'https://updates.push.services.mozilla.com/wpush/v2/x', 'https://web.push.apple.com/x', 'https://db5p.notify.windows.com/w/?token=x'];
  bad text[] := array['https://example.com/x', 'https://fcm.googleapis.com.example.com/x', 'https://example.com/fcm.googleapis.com/', 'https://a@example.com/push.apple.com/', 'https://evilgoogleapis.com/x', 'http://web.push.apple.com/x', 'https://web.push.apple.com:8443/x'];
  e text;
  ok int := 0;
begin
  insert into auth.users (id, email) values (u, u || '@test.invalid');
  -- They agreed to be stored online (supabase/tests/consent.sql checks what happens without).
  insert into public.consents (user_id, version, given) select id, 1, true from auth.users where email like '%@test.invalid';
  foreach e in array good loop
    insert into public.push_subscriptions (endpoint, user_id, p256dh, auth) values (e, u, 'k', 'a');
    ok := ok + 1;
  end loop;
  foreach e in array bad loop
    begin
      insert into public.push_subscriptions (endpoint, user_id, p256dh, auth) values (e, u, 'k', 'a');
      raise exception 'FAIL accepted %', e;
    exception when check_violation then ok := ok + 1;
    end;
  end loop;
  raise exception 'ALL_OK %', ok;
end;
$$;
