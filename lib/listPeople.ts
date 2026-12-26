// Who sees a list and who did what on it: one answer for the rows, the "Shared with …" line
// and (later) the chore picker. Pure, unit-tested; the screens read it through useListPeople.

import { resolveWho } from './attribution';
import type { ListItem } from './lists';
import { assignColors, isColor, PERSON_PALETTE } from './personColors';

export type ListPerson = { id: string; name: string; color: string };

export type ListPeopleInput = {
  /** Whose list it is (the account it lives in). */
  owner: string;
  /** Who is looking. */
  viewer: string;
  /** Who sees it besides the owner, when the viewer can tell (the owner's own members with `lists`). */
  members: string[];
  /** Names and colour preferences known for these accounts. */
  profiles: Record<string, { name: string; color: string | null } | undefined>;
  /** What the viewer calls them (their own word), by account. */
  nicknames?: Record<string, string | undefined>;
  /** The viewer's own colour, shown at once. */
  myColor?: string | null;
  entries: Pick<ListItem, 'addedBy' | 'doneBy' | 'assignee'>[];
  /** Others to name, such as the people taking turns. */
  extra?: string[];
  /** The word for someone whose name can't be read (they left, or no name yet). */
  someone: string;
};

export type ListPeople = {
  /** Someone else sees this list: who did what is shown. */
  active: boolean;
  /** The people it is shared with, besides the owner, for "Shared with …" (owner's side only). */
  members: ListPerson[];
  /** Whoever did it, when that is someone other than the viewer; undefined for the viewer or nobody known. */
  other: (by: string | undefined) => ListPerson | undefined;
};

export const NO_PEOPLE: ListPeople = { active: false, members: [], other: () => undefined };

/**
 * Whose profiles a list screen reads to name them: its owner, who sees it, who added or ticked,
 * who does each chore and who takes turns. Typed first names and the signed-out "me" need none.
 */
export function idsToRead(owner: string | undefined, members: string[], entries: Pick<ListItem, 'addedBy' | 'doneBy' | 'assignee'>[], extra: string[] = []): string[] {
  const actors = [...entries.flatMap((e) => [e.addedBy, e.doneBy, e.assignee]), ...extra].filter((x): x is string => !!x && x !== 'me' && !x.startsWith('~'));
  return [...new Set([owner ?? '', ...members, ...actors])].filter(Boolean).sort();
}

/** Their first name: my word for them, else the first word of their profile's name. */
const firstName = (input: ListPeopleInput, id: string) => (input.nicknames?.[id] || (input.profiles[id]?.name ?? '').trim().split(/\s+/)[0] || input.someone);

export function listPeople(input: ListPeopleInput): ListPeople {
  const { owner, viewer, members, entries } = input;
  // Seen by nobody else: nothing changes on screen.
  const active = viewer !== owner || members.length > 0;
  if (!active) return NO_PEOPLE;
  const actors = [...entries.flatMap((e) => [e.addedBy, e.doneBy, e.assignee]), ...(input.extra ?? [])].filter((x): x is string => !!x && !x.startsWith('~')).map((x) => resolveWho(x, owner));
  const ids = [...new Set([owner, viewer, ...members, ...actors])].sort();
  const prefs = (list: string[]) => list.map((id) => ({ id, pref: id === viewer && isColor(input.myColor) ? input.myColor : input.profiles[id]?.color }));
  const colors = assignColors(owner, prefs(ids), PERSON_PALETTE);
  // Someone not on these entries yet still gets a colour of their own.
  const person = (id: string): ListPerson => ({ id, name: firstName(input, id), color: colors[id] ?? assignColors(owner, prefs([...ids, id]), PERSON_PALETTE)[id] });
  return {
    active,
    members: [...new Set(members)].filter((m) => m !== owner).map(person).sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id)),
    other: (by) => {
      if (!by) return undefined;
      const id = resolveWho(by, owner);
      return id === viewer ? undefined : person(id);
    },
  };
}
