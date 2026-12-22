-- "remeed design": who can read what, years added and taken back, the circle's limit.
-- Run after 20261224000000_design.sql. Nothing is kept: the expected result is the
-- error "ALL_OK …"; any other error names the failed check.
do $$
declare
  o uuid := gen_random_uuid();
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  h1 text := repeat('1', 64);
  h2 text := repeat('2', 64);
  t timestamptz;
  v jsonb;
  ok int := 0;
  fn text;
begin
  insert into auth.users (id, email) values (o, o || '@test.invalid'), (a, a || '@test.invalid'), (b, b || '@test.invalid');
  -- They agreed to be stored online (supabase/tests/consent.sql checks what happens without).
  insert into public.consents (user_id, version, given) select id, 1, true from auth.users where email like '%@test.invalid';

  -- Not on sale: no limit.
  update public.app_config set value = '{"selling": false}' where key = 'design';
  if not public.circle_room(o) then raise exception 'FAIL a limit before the sale'; end if;
  ok := ok + 1;
  insert into public.shares (owner_id, member_id, role, scopes, notify) values (o, a, 'viewer', '{stock}', '{}'), (o, b, 'viewer', '{stock}', '{}');
  ok := ok + 1;

  -- On sale: those already there stay and can be changed, a new one is refused.
  update public.app_config set value = '{"selling": true}' where key = 'design';
  update public.shares set role = 'editor' where owner_id = o;
  if (select count(*) from public.shares where owner_id = o and role = 'editor') <> 2 then raise exception 'FAIL people already there'; end if;
  ok := ok + 1;
  delete from public.shares where owner_id = o and member_id = b;
  insert into public.invites (code_hash, owner_id, role, scopes) values (h1, o, 'viewer', '{stock}'), (h2, o, 'editor', '{lists}');
  begin
    perform public.claim_invite(h1, b);
    raise exception 'FAIL a second person without the plan';
  exception when raise_exception then
    if sqlerrm <> 'circle_full' then raise; end if;
    ok := ok + 1;
  end;
  if (select used_at from public.invites where code_hash = h1) is not null then raise exception 'FAIL the refused invitation was used up'; end if;
  ok := ok + 1;
  -- The same person accepting again is not a new one.
  if public.claim_invite(h2, a) is null then raise exception 'FAIL the same person again'; end if;
  ok := ok + 1;

  -- A payment adds a year, once; another adds one more.
  if not public.design_paid('cs_1', 'pi_1', o, 499, 'usd') or public.design_paid('cs_1', 'pi_1', o, 499, 'usd') then raise exception 'FAIL paid once'; end if;
  select until into t from public.plans where user_id = o;
  if t not between now() + interval '364 days' and now() + interval '367 days' then raise exception 'FAIL a year, got %', t; end if;
  ok := ok + 1;
  if public.claim_invite(h1, b) is null then raise exception 'FAIL a second person with the plan'; end if;
  ok := ok + 1;
  perform public.design_paid('cs_2', 'pi_2', o, 499, 'usd');
  if (select until from public.plans where user_id = o) <> t + interval '1 year' then raise exception 'FAIL two years'; end if;
  ok := ok + 1;
  if not public.design_refunded('pi_2') or public.design_refunded('pi_2') or public.design_refunded('pi_x') then raise exception 'FAIL refund once'; end if;
  if (select until from public.plans where user_id = o) <> t then raise exception 'FAIL refund takes its year'; end if;
  ok := ok + 1;
  -- A gift has no end, paid or not.
  insert into public.plans (user_id, until, source) values (a, null, 'gift');
  perform public.design_paid('cs_3', 'pi_3', a, 499, 'usd');
  if not public.has_design(a) or (select until from public.plans where user_id = a) is not null then raise exception 'FAIL a gift stays'; end if;
  ok := ok + 1;
  if public.design_paid('cs_4', 'pi_4', gen_random_uuid(), 499, 'usd') then raise exception 'FAIL an account that is gone'; end if;
  ok := ok + 1;

  -- Signed in: my own state, nothing else.
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  v := public.design_state();
  if v ->> 'active' <> 'false' or v ->> 'selling' <> 'true' or v ->> 'until' is not null then raise exception 'FAIL state %', v; end if;
  ok := ok + 1;
  foreach fn in array array[
    'select 1 from public.plans', 'select 1 from public.payments', 'select 1 from public.app_config',
    format('insert into public.plans (user_id, source) values (%L, %L)', b, 'gift'),
    format('select public.design_paid(%L, %L, %L, 1, %L)', 's', 'i', b, 'usd'), 'select public.design_refunded(''pi_1'')',
    format('select public.has_design(%L)', o), format('select public.circle_room(%L)', o),
    'update public.app_config set value = ''{}''']
  loop
    begin
      execute fn;
      raise exception 'FAIL allowed: %', fn;
    exception when insufficient_privilege then ok := ok + 1;
    end;
  end loop;
  perform set_config('role', 'anon', true);
  begin
    perform public.design_state();
    raise exception 'FAIL anon reads the state';
  exception when insufficient_privilege then ok := ok + 1;
  end;
  raise exception 'ALL_OK %', ok;
end $$;
