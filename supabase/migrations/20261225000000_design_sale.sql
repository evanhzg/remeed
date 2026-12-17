-- "remeed design": trying the payment before the sale, and taking an order back.

-- Accounts listed in app_config design.testers can order with the payment
-- provider's test cards while nothing is on sale.
create function public.design_tester(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select value -> 'testers' ? p_user::text from public.app_config where key = 'design'), false);
$$;
revoke all on function public.design_tester(uuid) from public, anon, authenticated;
grant execute on function public.design_tester(uuid) to service_role;

-- The last order that can still be taken back. The law gives 14 days, longer when
-- they end on a weekend or a holiday: 20 for everyone covers every case.
create function public.design_withdrawable(p_user uuid) returns table (session text, intent text, until timestamptz)
language sql stable security definer set search_path = '' as $$
  select p.session, p.intent, p.created_at + interval '20 days'
  from public.payments p
  where p.user_id = p_user and p.refunded_at is null and p.intent is not null and p.created_at > now() - interval '20 days'
  order by p.created_at desc limit 1;
$$;
revoke all on function public.design_withdrawable(uuid) from public, anon, authenticated;
grant execute on function public.design_withdrawable(uuid) to service_role;

create or replace function public.design_state() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'active', public.has_design(auth.uid()),
    'until', (select until from public.plans where user_id = auth.uid()),
    'selling', public.design_selling(),
    'test', not public.design_selling() and public.design_tester(auth.uid()),
    'withdraw_until', (select w.until from public.design_withdrawable(auth.uid()) w));
$$;
