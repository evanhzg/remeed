// Chores and routines on task and custom lists: lists that start over every day or week, who does
// each entry, and chores that take turns. All worked out from the date on each phone at read time:
// nothing is written at midnight, so two phones can't disagree and an older app loses nothing.
// Boundaries are each viewer's own local midnight (also across a daylight saving change).

import type { List, ListItem, Repeat, Rota } from './lists';

export type { Repeat, Rota };

const DAY = 86_400_000;
/** A local calendar day as a whole number: the same day gives the same number whatever the clock change. */
const dayNumber = (at: number) => {
  const d = new Date(at);
  return Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY);
};

/** When the current period began: today's local midnight, or the last chosen week day's. */
export function periodStart(r: Repeat, now: number): number {
  const d = new Date(now);
  const back = r.every === 'week' ? (d.getDay() - r.day + 7) % 7 : 0;
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - back).getTime();
}

/** Which period `now` is in, counted from a fixed day: consecutive periods are consecutive numbers. */
export function periodIndex(r: Repeat, now: number): number {
  const n = dayNumber(periodStart(r, now));
  return r.every === 'week' ? Math.floor(n / 7) : n;
}

/** Ticked in an earlier period of a list that starts over: to do again. */
export const isStale = (list: Pick<List, 'repeat'>, e: ListItem, now: number): boolean =>
  !!list.repeat && e.done && !e.session && (e.doneAt ?? 0) < periodStart(list.repeat, now);

/** The entries as they stand now: on a list that starts over, what was ticked before this period is to do again. */
export function current(list: Pick<List, 'id' | 'repeat'> | undefined, entries: ListItem[], now: number): ListItem[] {
  if (!list?.repeat || !entries.some((e) => e.listId === list.id && isStale(list, e, now))) return entries;
  return entries.map((e) => (e.listId === list.id && isStale(list, e, now) ? { ...e, done: false, doneAt: undefined, doneBy: undefined, swap: undefined } : e));
}

/** The signed-out key "me" (a list made before signing in) is its owner. */
const norm = (p: string | undefined, owner?: string): string | undefined => (p === 'me' && owner ? owner : p);

/** Who an entry was given to, as one key: an account id, or "~" and a typed name. */
export const personOf = (e: Pick<ListItem, 'assignee' | 'assigneeName'>): string | undefined => e.assignee ?? (e.assigneeName ? `~${e.assigneeName}` : undefined);
/** The fields for a person's key. */
export const assigneeOf = (p: string | undefined): Pick<ListItem, 'assignee' | 'assigneeName'> =>
  !p ? { assignee: undefined, assigneeName: undefined } : p.startsWith('~') ? { assignee: undefined, assigneeName: p.slice(1) } : { assignee: p, assigneeName: undefined };

/** The longest first name typed for someone without the app. */
export const NAME_MAX = 30;
export const typedName = (s: string): string => s.trim().replace(/\s+/g, ' ').slice(0, NAME_MAX);

/** Who does it now: with turns, each period moves every chore one person on. */
export function whoNow(list: Pick<List, 'repeat' | 'rota'>, e: ListItem, now: number, owner?: string): string | undefined {
  const p = norm(personOf(e), owner);
  const r = list.rota;
  if (!p || !r || !list.repeat || r.people.length < 2) return p;
  const i = r.people.indexOf(p);
  if (i < 0) return p;
  const n = r.people.length;
  const k = periodIndex(list.repeat, now) - r.from;
  return r.people[(((i + k) % n) + n) % n];
}

/** The people a list's chores are given to, in the order they first appear: who takes turns by default. */
export function peopleOn(list: Pick<List, 'id' | 'repeat' | 'rota'>, entries: ListItem[], now: number, owner?: string): string[] {
  const seen: string[] = [];
  for (const e of entries) {
    if (e.listId !== list.id) continue;
    const p = whoNow(list, e, now, owner);
    if (p && !seen.includes(p)) seen.push(p);
  }
  return seen;
}

/**
 * Turns start, change order or stop from the current period: each entry keeps who does it now,
 * and the new order counts from today. Returns the list's new rota and the entries to rewrite.
 */
export function rebase(list: Pick<List, 'id' | 'repeat' | 'rota'>, entries: ListItem[], people: string[] | undefined, now: number, owner?: string): { rota?: Rota; changed: ListItem[] } {
  const changed = entries.flatMap((e) => {
    if (e.listId !== list.id) return [];
    const p = whoNow(list, e, now, owner);
    return p !== personOf(e) ? [{ ...e, ...assigneeOf(p) }] : [];
  });
  const all = people ? [...new Set(people.map((p) => norm(p, owner)!))] : undefined;
  const rota = all && all.length > 1 && list.repeat ? { people: all, from: periodIndex(list.repeat, now) } : undefined;
  return { rota, changed };
}

/** The person to store so that `picked` does it now: with turns, counted back to when they started. */
export function storedFor(list: Pick<List, 'repeat' | 'rota'>, chosen: string | undefined, now: number, owner?: string): string | undefined {
  const picked = norm(chosen, owner);
  const r = list.rota;
  if (!picked || !r || !list.repeat || r.people.length < 2) return picked;
  const i = r.people.indexOf(picked);
  if (i < 0) return picked;
  const n = r.people.length;
  const k = periodIndex(list.repeat, now) - r.from;
  return r.people[(((i - k) % n) + n) % n];
}
