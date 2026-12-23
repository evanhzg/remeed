-- Meeds kept by the account: taken in once, added to within a day's limits, spent once, only with the plan.
-- Run after 20270107000000_meeds.sql. One block that ends with an exception, so nothing it creates is kept:
-- the expected result is the error "ALL_OK …"; any other error names the failed check.
do $$
declare
  a uuid := gen_random_uuid();   -- has the plan, stores online
  b uuid := gen_random_uuid();   -- no plan
  n uuid := gen_random_uuid();   -- has the plan, keeps everything on the device
  today text := to_char(current_date, 'YYYY-MM-DD');
  yesterday text := to_char(current_date - 1, 'YYYY-MM-DD');
  j jsonb;
  t text;
  ok int := 0;
begin
  insert into auth.users (id, email) select u, u || '@test.invalid' from unnest(array[a, b, n]) u;
  insert into public.consents (user_id, version, given) values (a, 1, true), (b, 1, true), (n, 1, false);
  insert into public.plans (user_id, until, source) values (a, null, 'gift'), (n, null, 'gift');
  -- What the app had stored: 2 keys yesterday, January 2025 (31 days of 16, and digits past what a day may have), junk, a colour set, a piece.
  insert into public.records (user_id, store, id, data, updated_at) values
    (a, 'settings', 'meeds', jsonb_build_object(
      'kept', jsonb_build_object('r:x:' || yesterday, yesterday, 'd:' || yesterday, yesterday, 's:bad', '2026-02-31', 'c:old', 'nope'),
      'folded', jsonb_build_object('until', '2025-02-28', 'days', jsonb_build_object('2025-01', repeat('5531', 31), '2025-02', repeat('0000', 28) || '9999', '2025-13', '1111', 'x', '1')),
      'spent', '[{"at":"2026-12-01T10:00:00.000Z","what":"lagon","cost":60,"until":"2026-12-31T10:00:00.000Z"},{"at":"x"}]'::jsonb), now()),
    (a, 'settings', 'meeds-pieces', '{"list":[{"id":"trefle","at":"2026-12-02T10:00:00.000Z","cost":30},{"id":"Bad Id","at":"x","cost":1}]}', now()),
    (b, 'settings', 'meeds', jsonb_build_object('spent', '[]'::jsonb, 'kept', jsonb_build_object('d:' || yesterday, yesterday)), now());

  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);

  /* ---------- Nobody reads or writes the tables themselves ---------- */
  foreach t in array array['meeds_accounts', 'meeds_days', 'meeds_opened', 'meeds_extra'] loop
    begin
      execute format('select 1 from public.%I', t);
      raise exception 'FAIL % can be read', t;
    exception when insufficient_privilege then ok := ok + 1;
    end;
    begin
      execute format('insert into public.%I (user_id) values (%L)', t, a);
      raise exception 'FAIL % can be written', t;
    exception when insufficient_privilege then ok := ok + 1;
    end;
  end loop;
  begin
    perform public.meeds_give(a || '@test.invalid', 999);
    raise exception 'FAIL giving to oneself';
  exception when insufficient_privilege then ok := ok + 1;
  end;
  begin
    perform public.meeds_take_in(a);
    raise exception 'FAIL taking in by hand';
  exception when insufficient_privilege then ok := ok + 1;
  end;

  /* ---------- Taken in, once ---------- */
  j := public.meeds_sync();
  -- 31 × 16 + 4 − 60 − 30
  if (j ->> 'balance')::int <> 410 then raise exception 'FAIL taken in: %', j ->> 'balance'; end if;
  if j -> 'days' ->> yesterday <> '1001' or j -> 'days' ->> '2025-01-31' <> '5531' or j -> 'days' ? '2025-03-01' then raise exception 'FAIL the days: %', j -> 'days'; end if;
  if jsonb_array_length(j -> 'opened') <> 1 or (j ->> 'extra')::int <> -60 then raise exception 'FAIL opened and spent'; end if;
  ok := ok + 3;
  update public.records set data = jsonb_set(data, '{kept}', (data -> 'kept') || jsonb_build_object('c:later', yesterday)), updated_at = now() where store = 'settings' and id = 'meeds';
  if (public.meeds_sync() ->> 'balance')::int <> 410 then raise exception 'FAIL taken in twice'; end if;
  ok := ok + 1;

  /* ---------- A day goes up, within its limits, never down ---------- */
  if (public.meeds_sync(jsonb_build_object(today, '2100')) ->> 'balance')::int <> 413 then raise exception 'FAIL a day added'; end if;
  if (public.meeds_sync(jsonb_build_object(today, '1000')) ->> 'balance')::int <> 413 then raise exception 'FAIL a day went down'; end if;
  if (public.meeds_sync(jsonb_build_object(today, '2100')) ->> 'balance')::int <> 413 then raise exception 'FAIL the same twice'; end if;
  if (public.meeds_sync(jsonb_build_object(today, '9999')) ->> 'balance')::int <> 426 then raise exception 'FAIL past the limits'; end if;
  ok := ok + 4;
  j := public.meeds_sync(jsonb_build_object('2026-02-31', '5531', 'x', '5531', to_char(current_date + 5, 'YYYY-MM-DD'), '5531', to_char(current_date - 500, 'YYYY-MM-DD'), '5531', yesterday, 'abcd'));
  if (j ->> 'balance')::int <> 426 then raise exception 'FAIL days that can''t be: %', j ->> 'balance'; end if;
  if (public.meeds_sync('[1]') ->> 'balance')::int <> 426 or (public.meeds_sync(null) ->> 'balance')::int <> 426 then raise exception 'FAIL not days at all'; end if;
  ok := ok + 2;

  /* ---------- Opening ---------- */
  j := public.meeds_open('aurore');
  if (j ->> 'balance')::int <> 336 or jsonb_array_length(j -> 'opened') <> 2 then raise exception 'FAIL opening'; end if;
  if (public.meeds_open('aurore') ->> 'balance')::int <> 336 then raise exception 'FAIL paid twice'; end if;
  ok := ok + 2;
  perform public.meeds_open('crepuscule'); perform public.meeds_open('large'); perform public.meeds_open('constellation'); perform public.meeds_open('ecailles');
  begin
    perform public.meeds_open('carnet');
    raise exception 'FAIL opened without enough';
  exception when raise_exception then
    if sqlerrm <> 'not_enough' then raise; end if;
    ok := ok + 1;
  end;
  begin
    perform public.meeds_open('lagon');
    raise exception 'FAIL opened what does not exist';
  exception when raise_exception then
    if sqlerrm <> 'no_piece' then raise; end if;
    ok := ok + 1;
  end;

  /* ---------- Given by hand ---------- */
  perform set_config('role', 'postgres', true);
  if public.meeds_give(upper(a || '@test.invalid'), 100) <> 100 or public.meeds_give(a || '@test.invalid', -20) <> 80 then raise exception 'FAIL giving'; end if;
  if public.meeds_balance(a) <> 116 then raise exception 'FAIL given: %', public.meeds_balance(a); end if;
  ok := ok + 2;

  /* ---------- Without the plan ---------- */
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  if public.meeds_sync(jsonb_build_object(today, '5531')) <> '{"plan": false}' then raise exception 'FAIL earning without the plan'; end if;
  begin
    perform public.meeds_open('trefle');
    raise exception 'FAIL opening without the plan';
  exception when raise_exception then
    if sqlerrm <> 'no_plan' then raise; end if;
    ok := ok + 1;
  end;
  perform set_config('role', 'postgres', true);
  if exists (select 1 from public.meeds_days where user_id = b) then raise exception 'FAIL something kept without the plan'; end if;
  -- What the app noted before counts once the plan starts.
  insert into public.plans (user_id, until, source) values (b, now() + interval '1 year', 'paid');
  perform set_config('role', 'authenticated', true);
  if (public.meeds_sync() ->> 'balance')::int <> 3 then raise exception 'FAIL what was there before the plan'; end if;
  ok := ok + 3;
  -- It ends: nothing goes, nothing is added; it starts again: all of it is there.
  perform set_config('role', 'postgres', true);
  update public.plans set until = now() - interval '1 day' where user_id = b;
  perform set_config('role', 'authenticated', true);
  if public.meeds_sync(jsonb_build_object(today, '5531')) <> '{"plan": false}' then raise exception 'FAIL earning after the plan'; end if;
  perform set_config('role', 'postgres', true);
  if public.meeds_balance(b) <> 3 then raise exception 'FAIL lost with the plan'; end if;
  ok := ok + 2;

  /* ---------- Kept on the device: no day is stored, gifts are ---------- */
  perform public.meeds_give(n || '@test.invalid', 40);
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', n, 'role', 'authenticated')::text, true);
  j := public.meeds_sync(jsonb_build_object(today, '5531'));
  if (j ->> 'stored')::boolean or j -> 'days' <> '{}' or (j ->> 'extra')::int <> 40 then raise exception 'FAIL without agreement: %', j; end if;
  j := public.meeds_open('trefle');
  if jsonb_array_length(j -> 'opened') <> 1 or j -> 'balance' <> 'null' or j -> 'days' <> '{}' then raise exception 'FAIL opening without agreement: %', j; end if;
  ok := ok + 2;

  /* ---------- "Ne plus stocker en ligne", the copy, and signed out ---------- */
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  j := public.export_stored() -> 'meeds';
  if jsonb_array_length(j -> 'opened') <> 6 or jsonb_array_length(j -> 'extra') <> 3 or jsonb_array_length(j -> 'days') <> 33 or j::text like '%user_id%' then raise exception 'FAIL the copy: %', j; end if;
  if not (public.export_stored() ? 'account' and public.export_stored() ? 'plan') then raise exception 'FAIL the copy lost the rest'; end if;
  ok := ok + 2;
  perform public.consent_withdraw(1);
  j := public.meeds_sync(jsonb_build_object(today, '5531'));
  if (j ->> 'stored')::boolean or j -> 'days' <> '{}' or (j ->> 'extra')::int <> 80 or jsonb_array_length(j -> 'opened') <> 6 then raise exception 'FAIL after the no: %', j; end if;
  perform set_config('role', 'postgres', true);
  if exists (select 1 from public.meeds_days where user_id = a) then raise exception 'FAIL days left online'; end if;
  ok := ok + 2;
  perform set_config('role', 'anon', true);
  perform set_config('request.jwt.claims', '{}', true);
  begin
    perform public.meeds_sync();
    raise exception 'FAIL signed out';
  exception when insufficient_privilege then ok := ok + 1;
  end;

  /* ---------- Everything goes with the account ---------- */
  perform set_config('role', 'postgres', true);
  delete from auth.users where id = a;
  if exists (select 1 from public.meeds_opened where user_id = a) or exists (select 1 from public.meeds_extra where user_id = a) then raise exception 'FAIL left after the account'; end if;
  ok := ok + 1;
  raise exception 'ALL_OK % checks', ok;
end;
$$;
