-- Testers, and orders that can be taken back. Run after 20261225000000_design_sale.sql.
-- Nothing is kept: the expected result is the error "ALL_OK …".
do $$
declare
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  v jsonb;
  ok int := 0;
  fn text;
begin
  insert into auth.users (id, email) values (a, a || '@test.invalid'), (b, b || '@test.invalid');
  update public.app_config set value = jsonb_build_object('selling', false, 'testers', jsonb_build_array(a)) where key = 'design';
  if not public.design_tester(a) or public.design_tester(b) then raise exception 'FAIL testers'; end if;
  ok := ok + 1;
  -- A tester's circle has no limit either: nothing is on sale.
  if not public.circle_room(a) then raise exception 'FAIL limit for a tester'; end if;
  ok := ok + 1;

  if exists (select 1 from public.design_withdrawable(a)) then raise exception 'FAIL nothing to take back yet'; end if;
  perform public.design_paid('cs_1', 'pi_1', a, 499, 'eur');
  update public.payments set created_at = now() - interval '19 days' where session = 'cs_1';
  perform public.design_paid('cs_2', 'pi_2', a, 499, 'eur');
  if (select intent from public.design_withdrawable(a)) <> 'pi_2' then raise exception 'FAIL the last order first'; end if;
  ok := ok + 1;
  perform public.design_refunded('pi_2');
  if (select intent from public.design_withdrawable(a)) <> 'pi_1' then raise exception 'FAIL then the one before'; end if;
  ok := ok + 1;
  update public.payments set created_at = now() - interval '21 days' where session = 'cs_1';
  if exists (select 1 from public.design_withdrawable(a)) then raise exception 'FAIL too late'; end if;
  ok := ok + 1;
  if exists (select 1 from public.design_withdrawable(b)) then raise exception 'FAIL someone else''s order'; end if;
  ok := ok + 1;
  update public.payments set created_at = now() where session = 'cs_1';

  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  v := public.design_state();
  if v ->> 'test' <> 'true' or v ->> 'selling' <> 'false' or v ->> 'withdraw_until' is null then raise exception 'FAIL tester state %', v; end if;
  ok := ok + 1;
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  v := public.design_state();
  if v ->> 'test' <> 'false' or v ->> 'withdraw_until' is not null then raise exception 'FAIL other state %', v; end if;
  ok := ok + 1;
  foreach fn in array array[format('select public.design_tester(%L)', a), format('select * from public.design_withdrawable(%L)', a)]
  loop
    begin
      execute fn;
      raise exception 'FAIL allowed: %', fn;
    exception when insufficient_privilege then ok := ok + 1;
    end;
  end loop;
  perform set_config('role', 'postgres', true);
  update public.app_config set value = value || '{"selling": true}' where key = 'design';
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  if public.design_state() ->> 'test' <> 'false' then raise exception 'FAIL test mode during the sale'; end if;
  ok := ok + 1;
  raise exception 'ALL_OK %', ok;
end $$;
