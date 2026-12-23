// Pouches: what is always carried, taken from the stock. An item's quantity stays everything
// the person owns, pouches included; `have` says how many of them are in the pouch, and what is
// at home is the rest. Pure, no I/O, unit-tested; storage in pouchesStore.ts, synced as
// settings/pouches (lib/sync.ts).

import { dayOf, typeOf } from './itemTypes';
import { DAY_MS, type Item } from './predict';
import { parseTime, type Reminder } from './reminders';

/** Without `itemId`: something that isn't in the stock (sugar, a copy of the prescription). `name` is kept so a line whose item was deleted can still be shown. */
export type PouchLine = { itemId?: string; name: string; want: number; have: number };
/** `remind`: when to be reminded of what is missing; null = never, absent = REMIND_AT. */
export type Pouch = { id: string; name: string; icon?: string; lines: PouchLine[]; remind?: string | null; createdAt: number; updatedAt: number };

export const REMIND_AT = '19:00';
export const POUCH_ICON = 'briefcase-medical';
export const MAX_POUCHES = 12;
export const MAX_LINES = 60;
/** In all the pouches: they are one synced record, of 64 KB at most. */
const MAX_ALL = 300;
export const MAX_COUNT = 999;
export const MAX_NAME = 60;

/* ---------- What is read from the disk or the account ---------- */

const count = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.min(MAX_COUNT, Math.floor(v)) : 0);
const isId = (v: unknown): v is string => typeof v === 'string' && !!v && v.length <= 64;
const text = (v: unknown) => (typeof v === 'string' ? v.trim().slice(0, MAX_NAME) : '');
const stamp = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : 0);

/** Names a line within its pouch: an item is there once, and so is anything else by its name. */
export const lineKey = (l: Pick<PouchLine, 'itemId' | 'name'>) => (l.itemId ? `item:${l.itemId}` : `free:${l.name.trim().toLowerCase()}`);

function cleanLines(v: unknown, max: number): PouchLine[] {
  const out: PouchLine[] = [];
  const seen = new Set<string>();
  for (const l of (Array.isArray(v) ? v : []) as Partial<PouchLine>[]) {
    if (out.length >= max) break;
    if (!l || typeof l !== 'object') continue;
    const name = text(l.name);
    if (!isId(l.itemId) && !name) continue;
    const line: PouchLine = { ...(isId(l.itemId) ? { itemId: l.itemId } : {}), name, want: count(l.want), have: count(l.have) };
    if (seen.has(lineKey(line))) continue;
    seen.add(lineKey(line));
    out.push(line);
  }
  return out;
}

/** The pouches as saved, or null when it isn't a list of them. */
export function cleanPouches(v: unknown): Pouch[] | null {
  if (!Array.isArray(v)) return null;
  const out: Pouch[] = [];
  let room = MAX_ALL;
  for (const p of v as Partial<Pouch>[]) {
    if (out.length >= MAX_POUCHES) break;
    if (!p || typeof p !== 'object' || !isId(p.id) || out.some((x) => x.id === p.id)) continue;
    const lines = cleanLines(p.lines, Math.min(MAX_LINES, room));
    room -= lines.length;
    const remind = p.remind === null ? null : typeof p.remind === 'string' && /^\d{2}:\d{2}$/.test(p.remind) && parseTime(p.remind) ? p.remind : undefined;
    out.push({
      id: p.id,
      name: text(p.name),
      ...(typeof p.icon === 'string' && p.icon && p.icon.length <= 40 ? { icon: p.icon } : {}),
      lines,
      ...(remind === undefined ? {} : { remind }),
      createdAt: stamp(p.createdAt),
      updatedAt: stamp(p.updatedAt),
    });
  }
  return out;
}

/** How many lines this pouch may hold, the others being what they are. */
export const linesAllowed = (pouches: Pouch[], id?: string) => Math.max(0, Math.min(MAX_LINES, MAX_ALL - pouches.reduce((n, p) => (p.id === id ? n : n + p.lines.length), 0)));

/* ---------- What is in them ---------- */

/**
 * The pouches as they can be: when the stock holds fewer than they claim (used elsewhere, corrected),
 * the first pouches keep theirs. For the screen: nothing is written.
 */
export function shownPouches(pouches: Pouch[], items: Pick<Item, 'id' | 'qty'>[]): Pouch[] {
  const left = new Map(items.map((i) => [i.id, Math.max(0, Math.floor(i.qty))]));
  return pouches.map((p) => ({
    ...p,
    lines: p.lines.map((l) => {
      const free = l.itemId ? left.get(l.itemId) : undefined;
      // Not from the stock, or no longer there: only counted here.
      if (free === undefined) return l;
      const have = Math.min(l.have, free);
      left.set(l.itemId!, free - have);
      return have === l.have ? l : { ...l, have };
    }),
  }));
}

/** How many of an item are in no pouch. */
export function atHome(pouches: Pouch[], items: Pick<Item, 'id' | 'qty'>[], itemId: string): number {
  const qty = Math.max(0, items.find((i) => i.id === itemId)?.qty ?? 0);
  const out = shownPouches(pouches, items).reduce((n, p) => n + (p.lines.find((l) => l.itemId === itemId)?.have ?? 0), 0);
  return Math.max(0, Math.round((qty - out) * 1000) / 1000);
}

/** The most this pouch can hold of an item: all there are, minus what the other pouches hold. */
export const mostIn = (pouches: Pouch[], items: Pick<Item, 'id' | 'qty'>[], itemId: string, pouchId?: string) =>
  Math.min(MAX_COUNT, Math.floor(atHome(pouches.filter((p) => p.id !== pouchId), items, itemId)));

export const missingOf = (l: Pick<PouchLine, 'want' | 'have'>) => Math.max(0, l.want - l.have);

export type LineView = {
  key: string;
  line: PouchLine;
  item?: Item;
  /** Its item was deleted from the stock. */
  gone: boolean;
  /** How many are at home; null when the stock can't say. */
  home: number | null;
  missing: number;
  /** How many of those can be put back now. */
  can: number;
};

export function linesOf(pouches: Pouch[], items: Item[], id: string): LineView[] {
  const pouch = shownPouches(pouches, items).find((p) => p.id === id);
  return (pouch?.lines ?? []).map((line) => {
    const item = line.itemId ? items.find((i) => i.id === line.itemId) : undefined;
    const home = item ? atHome(pouches, items, item.id) : null;
    const missing = missingOf(line);
    return { key: lineKey(line), line, item, gone: !!line.itemId && !item, home, missing, can: home === null ? missing : Math.min(missing, Math.floor(home)) };
  });
}

/* ---------- Taking out, putting back ---------- */

const withLines = (pouches: Pouch[], id: string, now: number, f: (l: PouchLine) => PouchLine) =>
  pouches.map((p) => (p.id === id ? { ...p, lines: p.lines.map(f), updatedAt: now } : p));

/** One less in the pouch, or null when there is none. What becomes of the stock is up to the caller. */
export function takeOne(pouches: Pouch[], items: Item[], id: string, key: string, now: number): Pouch[] | null {
  const row = linesOf(pouches, items, id).find((r) => r.key === key);
  if (!row || row.line.have < 1) return null;
  return withLines(pouches, id, now, (l) => (lineKey(l) === key ? { ...l, have: row.line.have - 1 } : l));
}

export type Moved = { key: string; name: string; n: number };

/** Fills these lines (all by default) up to what should be there, as far as there are some at home. The stock doesn't change. */
export function putBack(pouches: Pouch[], items: Item[], id: string, now: number, keys?: string[]): { pouches: Pouch[]; moved: Moved[]; short: Moved[] } {
  const rows = linesOf(pouches, items, id).filter((r) => r.missing > 0 && (!keys || keys.includes(r.key)));
  const as = (r: LineView, n: number): Moved => ({ key: r.key, name: r.item?.name ?? r.line.name, n });
  const byKey = new Map(rows.map((r) => [r.key, r]));
  const moved = rows.filter((r) => r.can > 0).map((r) => as(r, r.can));
  return {
    pouches: moved.length
      ? withLines(pouches, id, now, (l) => {
          const r = byKey.get(lineKey(l));
          return r ? { ...l, have: r.line.have + r.can } : l;
        })
      : pouches,
    moved,
    short: rows.filter((r) => r.can < r.missing).map((r) => as(r, r.missing - r.can)),
  };
}

/** The undo of the two above: `n` more (or fewer) in these lines, whatever happened to the others since. */
export function shift(pouches: Pouch[], id: string, by: { key: string; n: number }[], now: number): Pouch[] {
  const n = new Map(by.map((b) => [b.key, b.n]));
  return withLines(pouches, id, now, (l) => ({ ...l, have: count(Math.max(0, l.have + (n.get(lineKey(l)) ?? 0))) }));
}

/** "Used" means put on or opened, for what is replaced: the same rule as the item's own page. */
export const isReplaced = (item: Item) => !!item.changeEveryDays || typeOf(item) === 'insulin';

/* ---------- Dates on the boxes ---------- */

const EXPIRY_DAYS = 30;

/** The expiry date when it is near or past: what stays in a pouch is easily forgotten there. */
export function expirySoon(item: Pick<Item, 'expiresAt'> | undefined, now: number): { at: number; past: boolean } | null {
  const at = item?.expiresAt;
  if (!at || at > now + EXPIRY_DAYS * DAY_MS) return null;
  return { at, past: dayOf(at) < dayOf(now) };
}

/* ---------- A first content, from what is in the stock ---------- */

const OFTEN = /sucre|sugar|glucose|glucagon|dextro|c[eé]tone|ketone|bandelette|strip|aiguille|needle|lancet|lecteur|meter/i;

/** What many people with diabetes carry, among what this person really has. Never how many: that is theirs to say. */
export const suggested = (items: Item[]): Item[] =>
  items.filter((i) => i.qty >= 1 && (['pumpSite', 'insulin', 'supply'].includes(typeOf(i)) || OFTEN.test(i.name))).slice(0, 8);

/* ---------- The reminder ---------- */

export const pouchPreset = (id: string) => `pouch:${id}`;
/** Said by the pouch's own card on Today, and nobody's habit in a recap. */
export const isPouchReminder = (r: Pick<Reminder, 'preset'>) => !!r.preset?.startsWith('pouch:');
export const remindAt = (p: Pick<Pouch, 'remind'>): string | null => (p.remind === undefined ? REMIND_AT : p.remind);

/** Today, or tomorrow once the hour has passed: it never rings at once. */
export function firstDay(time: string, now: number): string {
  const d = new Date(now);
  const clock = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  if (time > clock) return dayOf(now);
  // From noon, so that a night of 23 or 25 hours is a night like the others.
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() + 1);
  return dayOf(d.getTime());
}

/**
 * The reminders as they should be: one for each pouch with something to put back, none for the others
 * or for `gone`. One that is there is left as it is, or it would ring again and forget a "later".
 * Its id comes from the pouch's, so two devices that make it make the same one.
 * The very same list when there is nothing to change.
 */
export function planReminders(reminders: Reminder[], pouches: Pouch[], items: Item[], now: number, title: (name: string) => string, gone: string[] = []): Reminder[] {
  let out = reminders;
  const drop = (preset: string, but?: Reminder) => {
    if (out.some((r) => r.preset === preset && r !== but)) out = out.filter((r) => r.preset !== preset || r === but);
  };
  for (const id of gone) drop(pouchPreset(id));
  for (const p of shownPouches(pouches, items)) {
    const preset = pouchPreset(p.id);
    const time = remindAt(p);
    if (!time || !p.lines.some((l) => missingOf(l) > 0)) {
      drop(preset);
      continue;
    }
    const there = out.find((r) => r.preset === preset);
    if (there) drop(preset, there);
    // `link`: marked done, it opens the pouch. That says nothing of what was put back.
    else out = [...out, { id: `pouch-${p.id}`, kind: 'custom', title: title(p.name), icon: p.icon ?? POUCH_ICON, time, everyDays: 1, nextDue: firstDay(time, now), enabled: true, preset, link: `/pouch/${encodeURIComponent(p.id)}` }];
  }
  return out;
}

/** The pouch was renamed, or its hour changed: its reminder follows. */
export function followPouch(reminders: Reminder[], before: Pouch, after: Pouch, now: number, title: (name: string) => string): Reminder[] {
  const time = remindAt(after);
  const patch: Partial<Reminder> = {
    ...(before.name !== after.name ? { title: title(after.name) } : {}),
    ...(before.icon !== after.icon ? { icon: after.icon ?? POUCH_ICON } : {}),
    ...(time && time !== remindAt(before) ? { time, nextDue: firstDay(time, now), later: undefined } : {}),
  };
  if (!Object.keys(patch).length || !reminders.some((r) => r.preset === pouchPreset(after.id))) return reminders;
  return reminders.map((r) => (r.preset === pouchPreset(after.id) ? { ...r, ...patch } : r));
}
