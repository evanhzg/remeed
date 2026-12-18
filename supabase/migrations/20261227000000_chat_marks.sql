-- What became of a "/" suggestion in a chat message (lib/chatSuggest.ts): added to a list, or
-- refused. One mark per suggestion, seen by whoever reads the message; its author may take it
-- back (undo). owner_id is the message's, so a thread's realtime filter catches marks too.

create table public.message_marks (
  message_id uuid not null references public.messages (id) on delete cascade,
  tag text not null check (char_length(tag) between 1 and 60),
  owner_id uuid not null references auth.users (id) on delete cascade,
  state text not null check (state in ('added', 'refused')),
  by_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (message_id, tag)
);
create index message_marks_owner_idx on public.message_marks (owner_id);

alter table public.message_marks enable row level security;
create policy "marks: read with their message" on public.message_marks for select to authenticated
  using (exists (select 1 from public.messages m where m.id = message_id and public.thread_visible(m.owner_id, m.thread)));
create policy "marks: anyone in the thread decides" on public.message_marks for insert to authenticated
  with check (
    by_id = (select auth.uid())
    and exists (select 1 from public.messages m where m.id = message_id and m.owner_id = message_marks.owner_id and public.thread_visible(m.owner_id, m.thread)));
create policy "marks: their author takes them back" on public.message_marks for delete to authenticated
  using (by_id = (select auth.uid()));
revoke all on public.message_marks from anon, authenticated;
grant select, delete, insert (message_id, tag, owner_id, state, by_id) on public.message_marks to authenticated;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'message_marks') then
    alter publication supabase_realtime add table public.message_marks;
  end if;
end;
$$;
