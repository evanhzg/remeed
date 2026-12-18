-- Sign-ups are open on remeed.fr, but only through a provider that vouches for the address
-- (Google, Facebook, SimpleLogin): Supabase has no mail sender here to confirm an e-mail
-- sign-up, and an unconfirmed address taken first could later be joined by its real
-- owner signing in with Google (automatic linking by e-mail). Called by Supabase Auth's
-- "before user created" hook (auth config hook_before_user_created_uri), nobody else.
-- An invitation (supabase/functions/circle, app_metadata.invited, which only the server can
-- set) still creates an e-mail account. When e-mail confirmation works, a later migration lets 'email' through again.
create or replace function public.before_user_created(event jsonb)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
begin
  if coalesce(event #>> '{user,app_metadata,provider}', 'email') in ('email', 'phone')
     and coalesce(event #>> '{user,app_metadata,invited}', '') <> 'true' then
    return jsonb_build_object('error', jsonb_build_object('http_code', 403, 'message', 'email_signup_closed'));
  end if;
  return '{}'::jsonb;
end;
$$;

revoke execute on function public.before_user_created(jsonb) from public, anon, authenticated;
grant execute on function public.before_user_created(jsonb) to supabase_auth_admin;
