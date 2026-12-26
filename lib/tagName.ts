// Whom a thing is for, said after its title where everyone's things are shown together: notifications,
// the widget, Today ("Doliprane · Mamie"). No imports: the server functions copy it (scripts/build-functions.sh).

type TagLike = { id: string; name: string; color: string };
type Tagged = { for?: TagLike };

/** Whom a reminder is for: its own tag, else that of the stock item it takes from. */
export function reminderTag(r: Tagged & { itemId?: string }, items: readonly (Tagged & { id: string })[]): TagLike | undefined {
  if (r.for) return r.for;
  return r.itemId ? items.find((i) => i.id === r.itemId)?.for : undefined;
}

/** "Doliprane · Mamie"; the title alone when it is for the main person. */
export const named = (title: string, tag: { name: string } | undefined): string => (tag?.name ? `${title} · ${tag.name}` : title);
