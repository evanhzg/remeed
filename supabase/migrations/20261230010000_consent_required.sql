-- No answer is no longer a yes: from here on, an account that never agreed has nothing new stored,
-- whoever writes (public.storage_check, 20261230000000_consent.sql), and the push, sensor and CareLink
-- functions skip it. What it already has online stays, readable, until the person answers.
--
-- APPLY LATER, by hand: once the app that asks the question has been live long enough for people to
-- open it. Until they answer, this cuts their sensor and their reminders.
-- Who has not answered yet, with something online:
--   select count(distinct r.user_id) from public.records r
--   where r.data is not null and not exists (select 1 from public.consents c where c.user_id = r.user_id);
create or replace function public.storage_allowed(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select c.given and c.version >= public.consent_min_version()
    from public.consents c
    where c.user_id = p_user and c.kind = 'health_storage'
    order by c.id desc limit 1), false);
$$;
