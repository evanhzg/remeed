// Who things are for (R068). One main person per phone ("Me", or a name such as Noah) owns the
// health log; everyone else looked after (a parent, a child, a client, a pet) is a person here,
// and things (stock items, reminders, lists) carry a `for` tag naming them. Synced as the private
// setting settings/people (the circle never reads it); the tag copies the name and colour, so the
// circle sees them on what it already sees. Pure and unit-tested; storage in peopleStore.ts.

import { cleanEmergency, type Emergency, isBlank } from './emergency';
import { isColor, PERSON_PALETTE } from './personColors';

export type PersonKind = 'person' | 'pet';
export type Person = {
  id: string;
  name: string;
  color: string;
  kind: PersonKind;
  /** The conditions their report names (never the main person's log). */
  conditions?: string[];
  /** Their own emergency card (the main person's is settings/emergency). A pet's has no blood group. */
  card?: Emergency;
  /** When it was last changed (ms): the later side wins when two devices merge. */
  at: number;
  /** Removed: kept as a mark so that the removal holds when another device merges. */
  removed?: true;
};
export type People = { main: { name: string; at: number }; list: Person[] };
/** What a thing carries: the person's id, with a copy of their name and colour. */
export type Tag = { id: string; name: string; color: string };
/** Things that can be for someone. */
export type Tagged = { for?: Tag };

export const MAX_PEOPLE = 12;
export const MAX_NAME = 40;
const MAX_KEPT = 100;

const isId = (v: unknown): v is string => typeof v === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(v);
const nameOf = (v: unknown) => (typeof v === 'string' ? v.trim().slice(0, MAX_NAME) : '');
const atOf = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : 0);

/** A tag as saved or synced, or undefined. */
export function cleanTag(v: unknown): Tag | undefined {
  const t = v as Partial<Tag> | null | undefined;
  if (!t || typeof t !== 'object' || !isId(t.id)) return undefined;
  const name = nameOf(t.name);
  return name ? { id: t.id, name, color: isColor(t.color) ? t.color : PERSON_PALETTE[0] } : undefined;
}

/** A person's card as saved: none when blank; a pet's without a blood group. */
function cardOf(v: unknown, pet: boolean): { card?: Emergency } {
  const card = cleanEmergency(v);
  if (!card || isBlank(card)) return {};
  if (pet) delete card.blood;
  return { card };
}

function cleanPerson(v: unknown): Person | null {
  const p = v as Partial<Person> | null | undefined;
  if (!p || typeof p !== 'object' || !isId(p.id)) return null;
  const name = nameOf(p.name);
  if (!name && p.removed !== true) return null;
  const conditions = Array.isArray(p.conditions) ? [...new Set(p.conditions.filter((c): c is string => typeof c === 'string' && c.length <= 40))] : [];
  return {
    id: p.id,
    name,
    color: isColor(p.color) ? p.color : PERSON_PALETTE[0],
    kind: p.kind === 'pet' ? 'pet' : 'person',
    ...(conditions.length ? { conditions } : {}),
    ...cardOf(p.card, p.kind === 'pet'),
    at: atOf(p.at),
    ...(p.removed === true ? { removed: true as const } : {}),
  };
}

/** The synced record (settings/people), or null when it isn't one. */
export function cleanPeople(v: unknown): People | null {
  const r = v as Partial<People> | null | undefined;
  if (!r || typeof r !== 'object' || !Array.isArray(r.list)) return null;
  const seen = new Set<string>();
  const list: Person[] = [];
  for (const raw of r.list.slice(-MAX_KEPT)) {
    const p = cleanPerson(raw);
    if (!p || seen.has(p.id)) continue;
    seen.add(p.id);
    list.push(p);
  }
  const m = r.main as Partial<People['main']> | undefined;
  return { main: { name: nameOf(m?.name), at: atOf(m?.at) }, list };
}

export const EMPTY_PEOPLE: People = { main: { name: '', at: 0 }, list: [] };

/** The people one can tag, in the order they were added. */
export const livePeople = (p: People | null | undefined): Person[] => (p?.list ?? []).filter((x) => !x.removed);

/**
 * Two devices' lists put together person by person, so neither side's people are lost: for each
 * person the later change wins, and a removal wins a tie. The main person's name likewise.
 */
export function mergePeople(a: People | null, b: People | null): People | null {
  if (!a || !b) return a ?? b;
  const byId = new Map<string, Person>();
  for (const p of [...a.list, ...b.list]) {
    const had = byId.get(p.id);
    // A tie: a removal wins, then the side that has a card (an older app may have dropped it).
    if (!had || p.at > had.at || (p.at === had.at && ((p.removed && !had.removed) || (!had.removed && p.card && !had.card)))) byId.set(p.id, p);
  }
  // In the order first seen on either side. Nobody is dropped, even past MAX_PEOPLE (two phones adding
  // offline): only adding stops at the limit, so each of them can still be changed or removed.
  return { main: b.main.at > a.main.at ? b.main : a.main, list: [...byId.values()] };
}

/** The first colour not taken yet, else the palette goes round again. */
export const nextColor = (p: People | null | undefined): string => {
  const used = new Set(livePeople(p).map((x) => x.color));
  return PERSON_PALETTE.find((c) => !used.has(c)) ?? PERSON_PALETTE[livePeople(p).length % PERSON_PALETTE.length];
};

export const tagOf = (p: Pick<Person, 'id' | 'name' | 'color'>): Tag => ({ id: p.id, name: p.name, color: p.color });

/**
 * Things after a person was renamed, recoloured or removed: their copy follows, and a removed
 * person's tag goes (the things stay). A tag naming someone this device doesn't know yet (from
 * another device, or a circle member) is left alone. `null` when nothing changed.
 */
export function retag<T extends Tagged>(things: T[], people: People | null): T[] | null {
  if (!people) return null;
  const byId = new Map(people.list.map((p) => [p.id, p]));
  let changed = false;
  const out = things.map((x) => {
    const p = x.for ? byId.get(x.for.id) : undefined;
    if (!x.for || !p) return x;
    if (p.removed) {
      changed = true;
      const { for: _, ...rest } = x;
      return rest as T;
    }
    if (p.name === x.for.name && p.color === x.for.color) return x;
    changed = true;
    return { ...x, for: tagOf(p) };
  });
  return changed ? out : null;
}

/** How many of these things are for that person. */
export const countFor = (id: string, ...lists: Tagged[][]): number => lists.reduce((n, l) => n + l.filter((x) => x.for?.id === id).length, 0);

export { named, reminderTag } from './tagName';

/** The tags already used on a stock (someone else's, shared with me): what I may pick there. */
export function tagsIn(things: readonly Tagged[]): Tag[] {
  const byId = new Map<string, Tag>();
  for (const x of things) if (x.for && !byId.has(x.for.id)) byId.set(x.for.id, x.for);
  return [...byId.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/** A new person, or null when the name is empty or the list is full. */
export function addPerson(p: People | null, v: { name: string; kind: PersonKind; color?: string }, id: string, now: number): People | null {
  const base = p ?? EMPTY_PEOPLE;
  const name = nameOf(v.name);
  if (!name || livePeople(base).length >= MAX_PEOPLE) return null;
  const person: Person = { id, name, color: isColor(v.color) ? v.color : nextColor(base), kind: v.kind, at: now };
  return { ...base, list: [...base.list, person] };
}

export function changePerson(p: People, id: string, patch: Partial<Pick<Person, 'name' | 'color' | 'kind' | 'conditions' | 'card'>>, now: number): People {
  const name = patch.name === undefined ? undefined : nameOf(patch.name);
  return {
    ...p,
    list: p.list.map((x) =>
      x.id !== id || x.removed
        ? x
        : { ...x, ...patch, ...(name ? { name } : { name: x.name }), ...(patch.color && !isColor(patch.color) ? { color: x.color } : {}), at: Math.max(now, x.at + 1) },
    ),
  };
}

/** Removed for good: the mark stays so another device's merge doesn't bring them back. */
export const removePerson = (p: People, id: string, now: number): People => ({
  ...p,
  list: p.list.map((x) => (x.id === id ? { id: x.id, name: x.name, color: x.color, kind: x.kind, at: Math.max(now, x.at + 1), removed: true } : x)),
});

export const renameMain = (p: People | null, name: string, now: number): People => {
  const base = p ?? EMPTY_PEOPLE;
  return { ...base, main: { name: nameOf(name), at: Math.max(now, base.main.at + 1) } };
};

/* ---------- Showing one person's things (Stock, Plan, Lists) ---------- */

/** 'all', 'main' (the main person: things with no tag), or a person's id. */
export type ShowFor = string;
/** Above this many people, the switch is one picker instead of a row of chips. */
export const SWITCH_CHIPS = 5;

/** The choice still stands: 'all' once that person is gone, or when there is nobody to choose. */
export const validShow = (show: ShowFor | null | undefined, p: People | null | undefined): ShowFor => {
  const live = livePeople(p);
  if (!show || !live.length) return 'all';
  return show === 'all' || show === 'main' || live.some((x) => x.id === show) ? show : 'all';
};

/** Is a thing with this tag shown under that choice? Never used on Today, notifications or the widget. */
export const isShown = (show: ShowFor, tag: Pick<Tag, 'id'> | undefined): boolean => (show === 'all' ? true : show === 'main' ? !tag : tag?.id === show);

/**
 * Is a list shown under that choice? The Pharmacie and Courses lists with no name hold everyone's
 * to-buy entries, that person's too: they stay (D-43, never hide what someone needs).
 */
export const isListShown = (show: ShowFor, list: { kind: string; for?: Pick<Tag, 'id'> }): boolean =>
  isShown(show, list.for) || (!list.for && (list.kind === 'groceries' || list.kind === 'pharmacy'));

/** What a new thing is for while one person is shown: that person, or nobody named. */
export const tagForShown = (show: ShowFor, p: People | null | undefined): Tag | undefined => {
  const person = livePeople(p).find((x) => x.id === show);
  return person ? tagOf(person) : undefined;
};
