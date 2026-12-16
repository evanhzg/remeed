-- iOS widget (Scriptable): each widget holds a random token; only its SHA-256
-- is stored. The widget function trades a token for the account's summary.
create table public.widget_tokens (
  hash text primary key check (hash ~ '^[0-9a-f]{64}$'),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  tz text not null default 'Europe/Paris' check (char_length(tz) <= 64),
  lang text not null default 'fr' check (lang in ('fr', 'en')),
  created_at timestamptz not null default now(),
  last_used_at timestamptz
);
create index widget_tokens_user on public.widget_tokens (user_id);

alter table public.widget_tokens enable row level security;
create policy "read own widget tokens" on public.widget_tokens for select to authenticated using ((select auth.uid()) = user_id);
create policy "add own widget tokens" on public.widget_tokens for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "remove own widget tokens" on public.widget_tokens for delete to authenticated using ((select auth.uid()) = user_id);
revoke all on public.widget_tokens from anon, authenticated;
grant select (hash, created_at, last_used_at), insert (hash, tz, lang), delete on public.widget_tokens to authenticated;
