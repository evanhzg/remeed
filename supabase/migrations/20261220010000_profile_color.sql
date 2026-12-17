-- Each person picks the colour they appear in on shared goals (who ticked what).
-- Nullable: no choice yet = the app assigns one. '#rrggbb', lowercase.
-- Read is already circle-wide (policy "profiles: read own and circle") and a
-- person may only change their own row ("profiles: update own"); only the grants
-- below are new: the existing ones (user_id, name) stay.
alter table public.profiles add column color text constraint profiles_color_hex check (color ~ '^#[0-9a-f]{6}$');
grant insert (color), update (color) on public.profiles to authenticated;
