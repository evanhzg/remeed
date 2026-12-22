-- Who saw what: the owner can tell when each person of their circle last opened
-- what is shared with them. The last time only, per member and per scope: no
-- history, no count, nothing per element (data minimisation). Both sides read
-- it, nobody writes it directly. Checked by supabase/tests/share_views.sql.

create table public.share_views (
  owner_id uuid not null,
  member_id uuid not null,
  scope text not null check (scope in ('diabetes', 'reminders', 'stock', 'lists', 'goals')),
  seen_at timestamptz not null default now(),
  primary key (owner_id, member_id, scope),
  -- Gone with the share: revoked, left, or an account deleted.
  foreign key (owner_id, member_id) references public.shares (owner_id, member_id) on delete cascade
);

alter table public.share_views enable row level security;
create policy "share views: read mine" on public.share_views for select to authenticated
  using ((select auth.uid()) in (owner_id, member_id));
revoke all on public.share_views from anon, authenticated;
grant select on public.share_views to authenticated;

-- A scope no longer shared takes its row with it.
create function public.shares_drop_views() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.share_views v
  where v.owner_id = new.owner_id and v.member_id = new.member_id and not v.scope = any(new.scopes);
  return null;
end;
$$;
revoke all on function public.shares_drop_views() from public, anon, authenticated;
create trigger shares_drop_views after update of scopes on public.shares
for each row execute function public.shares_drop_views();

-- "I just opened these of p_owner's space." The member is the caller, the time
-- is the server's, only scopes shared with them count, and a row is written at
-- most once every 5 minutes.
create function public.mark_seen(p_owner uuid, p_scopes text[]) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  granted text[];
begin
  -- Locked, so that a scope being withdrawn right now can't get its row back.
  select s.scopes into granted from public.shares s where s.owner_id = p_owner and s.member_id = me for share;
  if not found then
    return;
  end if;
  insert into public.share_views as v (owner_id, member_id, scope, seen_at)
  select p_owner, me, g.scope, now()
  from (select distinct unnest(granted) as scope) g
  where g.scope = any(p_scopes)
  on conflict (owner_id, member_id, scope) do update set seen_at = excluded.seen_at
  where v.seen_at <= excluded.seen_at - interval '5 minutes';
end;
$$;
revoke all on function public.mark_seen(uuid, text[]) from public, anon;
grant execute on function public.mark_seen(uuid, text[]) to authenticated;
