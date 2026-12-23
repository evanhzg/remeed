-- Relations in the circle (PLAN 5g, 6b): what someone is to me, and the name I remember
-- them by. My own words, private to me: the other person never reads them, and they open
-- nothing. Only between two people who share at least one circle link, and gone with the
-- last one. Checked by supabase/tests/circle_relations.sql.
-- It can also be set on an invitation: the words become the inviter's once it is accepted.
-- The web app may be published before or after this migration.

create table public.circle_relations (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  other_id uuid not null references auth.users (id) on delete cascade,
  relation text check (relation in ('partner', 'parent', 'child', 'sibling', 'grandparent', 'friend', 'carer', 'nurse', 'other')),
  -- One's own word, with 'other' and only with it.
  label text check (char_length(btrim(label)) between 1 and 30),
  nickname text check (char_length(btrim(nickname)) between 1 and 60),
  updated_at timestamptz not null default now(),
  primary key (user_id, other_id),
  check (user_id <> other_id),
  check ((label is not null) = (relation is not distinct from 'other')),
  check (relation is not null or nickname is not null)
);

alter table public.circle_relations enable row level security;
create policy "relations: read mine" on public.circle_relations for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "relations: add for my circle" on public.circle_relations for insert to authenticated
  with check ((select auth.uid()) = user_id and exists (
    select 1 from public.shares s
    where (s.owner_id = user_id and s.member_id = other_id) or (s.member_id = user_id and s.owner_id = other_id)));
create policy "relations: change mine" on public.circle_relations for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id and exists (
    select 1 from public.shares s
    where (s.owner_id = user_id and s.member_id = other_id) or (s.member_id = user_id and s.owner_id = other_id)));
create policy "relations: remove mine" on public.circle_relations for delete to authenticated
  using ((select auth.uid()) = user_id);
create policy "dev accounts stay on dev" on public.circle_relations as restrictive for all to authenticated
  using (user_id <> all ((select public.hidden_accounts())::uuid[]) and other_id <> all ((select public.hidden_accounts())::uuid[]));
revoke all on public.circle_relations from anon, authenticated;
-- The key columns are in the update grant because an upsert names them; the trigger pins them.
grant select, delete, insert (user_id, other_id, relation, label, nickname), update (user_id, other_id, relation, label, nickname)
  on public.circle_relations to authenticated;

-- The key never changes, the time is the server's, and the link is held while the row is
-- written: a removal at the same moment waits, then takes the row with it.
create function public.circle_relations_before_write() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    new.user_id := old.user_id;
    new.other_id := old.other_id;
  end if;
  new.updated_at := now();
  new.label := btrim(new.label);
  new.nickname := btrim(new.nickname);
  -- Not for the server's own write on accepting an invitation: the share comes just after it.
  if auth.uid() is not null then
    perform 1 from public.shares s
    where (s.owner_id = new.user_id and s.member_id = new.other_id) or (s.member_id = new.user_id and s.owner_id = new.other_id)
    for share;
    if not found then
      raise exception 'not_in_circle' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function public.circle_relations_before_write() from public, anon, authenticated;
create trigger circle_relations_before_write before insert or update on public.circle_relations
for each row execute function public.circle_relations_before_write();

-- Removed, left, or erased: once no link remains either way, both people's words go.
create function public.shares_drop_relations() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- One at a time per pair, so that two links removed together don't each see the other.
  perform pg_advisory_xact_lock(hashtextextended('relations:' || least(old.owner_id, old.member_id) || greatest(old.owner_id, old.member_id), 0));
  if not exists (
    select 1 from public.shares s
    where (s.owner_id = old.owner_id and s.member_id = old.member_id) or (s.owner_id = old.member_id and s.member_id = old.owner_id)
  ) then
    delete from public.circle_relations r
    where (r.user_id = old.owner_id and r.other_id = old.member_id) or (r.user_id = old.member_id and r.other_id = old.owner_id);
  end if;
  return null;
end;
$$;
revoke all on function public.shares_drop_relations() from public, anon, authenticated;
create trigger shares_drop_relations after delete on public.shares
for each row execute function public.shares_drop_relations();

/* ---------- Set while inviting ---------- */

-- Read, like the rest of an invitation, by its owner only.
alter table public.invites
  add column relation text check (relation in ('partner', 'parent', 'child', 'sibling', 'grandparent', 'friend', 'carer', 'nurse', 'other')),
  add column label text check (char_length(btrim(label)) between 1 and 30),
  add column nickname text check (char_length(btrim(nickname)) between 1 and 60),
  add constraint invites_label_with_other check ((label is not null) = (relation is not distinct from 'other'));

-- The owner names their own waiting invitation; nothing else of it can change.
create policy "invites: name my waiting one" on public.invites for update to authenticated
  using ((select auth.uid()) = owner_id and used_at is null)
  with check ((select auth.uid()) = owner_id);
grant update (relation, label, nickname) on public.invites to authenticated;

-- claim_invite marks the invitation used, then makes the share, in one transaction.
create function public.invites_keep_words() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.relation is not null or new.nickname is not null then
    insert into public.circle_relations as r (user_id, other_id, relation, label, nickname)
    values (new.owner_id, new.used_by, new.relation, new.label, new.nickname)
    on conflict (user_id, other_id) do update set
      relation = coalesce(excluded.relation, r.relation),
      label = case when excluded.relation is null then r.label else excluded.label end,
      nickname = coalesce(excluded.nickname, r.nickname);
  end if;
  return null;
end;
$$;
revoke all on function public.invites_keep_words() from public, anon, authenticated;
create trigger invites_keep_words after update of used_by on public.invites
for each row when (old.used_by is null and new.used_by is not null) execute function public.invites_keep_words();

/* ---------- A copy of what is online (GDPR art. 15 and 20) ---------- */

-- export_stored, as it was, plus my words. Wrapped rather than rewritten, so that what
-- another migration added to it before this one is kept. A later one that redefines it
-- must keep 'circle_relations' (the test checks it).
alter function public.export_stored() rename to export_stored_before_relations;
revoke all on function public.export_stored_before_relations() from public, anon, authenticated;
create function public.export_stored() returns jsonb
language sql stable security definer set search_path = '' as $$
  select public.export_stored_before_relations() || jsonb_build_object('circle_relations',
    (select coalesce(jsonb_agg(to_jsonb(r) - 'user_id' order by r.updated_at, r.other_id), '[]')
     from public.circle_relations r where r.user_id = (select auth.uid())));
$$;
revoke all on function public.export_stored() from public, anon;
grant execute on function public.export_stored() to authenticated;
