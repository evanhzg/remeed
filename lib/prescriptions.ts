// Prescriptions picked up in several times ("à renouveler 5 fois"): how many pick-ups are left,
// when the next one opens, and one pharmacy trip for those that fall close together.
// Shared by the app and the push planner. Pure, no I/O. The pharmacist has the last word on dates.

import type { Entry } from './diabetes';
import { dayOf, resolveItem } from './itemTypes';
import { type Item, status, type StockMove } from './predict';
import { addDays } from './reminders';

export type Rx = {
  id: string;
  name: string;
  /** Who wrote it. */
  by?: string;
  /** First pick-up possible from this day (YYYY-MM-DD); used until one is done. */
  from: string;
  /** Pick-ups allowed in all, and done so far. */
  fills: number;
  done: number;
  /** Day of the latest pick-up. */
  last?: string;
  /** Days between two pick-ups. */
  every: number;
  /** Stock items it covers. */
  items: string[];
  /** Last day it is valid (YYYY-MM-DD); not set: VALID_MONTHS after `from` (validUntil). */
  until?: string;
  /** The validity pickUp wrote down, so pick-ups don't move it. Not typed: an edit of the dates or the count drops it. */
  autoUntil?: string;
  /** Days of notice before a pick-up, for the push; past a week, Today shows it that early too. */
  lead?: number;
};

export const DEFAULT_EVERY = 28;
export const MAX_FILLS = 24;
export const MAX_EVERY = 366;
/** A prescription without a date of its own is taken as valid this long. */
export const VALID_MONTHS = 12;
/** An end of validity this close is said, with the reminder to book the doctor. */
export const WARN_DAYS = 30;
export const MAX_LEAD = 60;
/** Pick-ups this close to the first one wait for a single trip. */
export const GROUP_DAYS = 7;
const MAX_RX = 50;
const MAX_ITEMS = 50;

const isDay = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));
const int = (v: unknown, min: number, max: number): number | null => (typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v))) : null);

/** The synced record (settings/prescriptions), or null when it isn't one. Broken lines are left out. */
export function cleanRx(v: unknown): Rx[] | null {
  const raw = (v as { list?: unknown } | null | undefined)?.list;
  if (!Array.isArray(raw)) return null;
  const out: Rx[] = [];
  for (const r of raw.slice(0, MAX_RX) as Partial<Rx>[]) {
    if (!r || typeof r.id !== 'string' || !r.id || r.id.length > 64 || typeof r.name !== 'string' || !isDay(r.from)) continue;
    if (out.some((x) => x.id === r.id)) continue;
    const fills = int(r.fills, 1, MAX_FILLS) ?? 1;
    const last = isDay(r.last) ? r.last : undefined;
    out.push({
      id: r.id,
      name: r.name.slice(0, 120),
      ...(typeof r.by === 'string' && r.by ? { by: r.by.slice(0, 120) } : {}),
      from: r.from,
      fills,
      done: last ? (int(r.done, 0, fills) ?? 0) : 0,
      ...(last ? { last } : {}),
      every: int(r.every, 1, MAX_EVERY) ?? DEFAULT_EVERY,
      items: Array.isArray(r.items) ? [...new Set(r.items.filter((i): i is string => typeof i === 'string' && i.length <= 64))].slice(0, MAX_ITEMS) : [],
      ...(isDay(r.until) ? { until: r.until } : {}),
      ...(isDay(r.autoUntil) ? { autoUntil: r.autoUntil } : {}),
      ...(int(r.lead, 0, MAX_LEAD) !== null ? { lead: int(r.lead, 0, MAX_LEAD)! } : {}),
    });
  }
  return out;
}

/** The same day VALID_MONTHS later (29 February: 28). */
export function defaultUntil(from: string): string {
  const [y, m, d] = from.split('-').map(Number);
  const last = new Date(y, m - 1 + VALID_MONTHS + 1, 0).getDate();
  return dayOf(new Date(y, m - 1 + VALID_MONTHS, Math.min(d, last), 12).getTime());
}
export function validUntil(rx: Pick<Rx, 'from' | 'until' | 'autoUntil' | 'done' | 'last' | 'every'>): string {
  if (rx.until || rx.autoUntil) return (rx.until || rx.autoUntil)!;
  const last = rx.done > 0 ? rx.last : undefined;
  // A latest pick-up no later than `from`: they were typed in afterwards, and `from` is only the day of
  // typing, so count back to the first. Otherwise `from` is the start, however early the next ones were.
  // Accepted limit: one typed in mid-course and picked up again before the validity was written down
  // (the version without it) looks the same as early pick-ups, and counts from the day of typing.
  const start = last && last <= rx.from ? addDays(last, -rx.every * (rx.done - 1)) : rx.from;
  const end = defaultUntil(start);
  // It was valid on the day of the latest pick-up, at least.
  return last && last > end ? last : end;
}
/**
 * The written-down validity to keep when the form edits a record. Nothing changed: the same one.
 * For a record counted back from its pick-ups (it ends before a year after `from`), an edit of the
 * latest one or of the count counts back again. A new `from`, or none done, starts over from `from`.
 */
export function editedAutoUntil(was: Rx | undefined, now: Pick<Rx, 'from' | 'done' | 'last' | 'every'>): string | undefined {
  if (!was?.autoUntil || now.from !== was.from) return undefined;
  if (now.done === was.done && (now.done === 0 || now.last === was.last)) return was.autoUntil;
  if (!now.done || !isDay(now.last) || was.autoUntil >= defaultUntil(was.from)) return undefined;
  const end = defaultUntil(addDays(now.last, -now.every * (now.done - 1)));
  return now.last > end ? now.last : end;
}
/** Past its validity: nothing more can be picked up with it. */
export const lapsed = (rx: Rx, today: string) => today > validUntil(rx);
/** Still has pick-ups, and its validity ends within WARN_DAYS. */
export const endsSoon = (rx: Rx, today: string) => rx.done < rx.fills && !lapsed(rx, today) && validUntil(rx) <= addDays(Date.parse(`${today}T12:00:00`), WARN_DAYS);

/** The day the pick-up after the latest one opens, whether or not the prescription is still valid then. */
const dueDay = (rx: Rx) => (rx.done > 0 && rx.last ? addDays(rx.last, rx.every) : rx.from);

/** The day the next pick-up opens, or null: none left, or the prescription is no longer valid by then. */
export function nextFill(rx: Rx, today: string): string | null {
  if (rx.done >= rx.fills || lapsed(rx, today)) return null;
  const due = dueDay(rx);
  return due > validUntil(rx) ? null : due;
}

/** No pick-up can follow the one that is next, picked up on its day or today. */
export function isLastFill(rx: Rx, today: string): boolean {
  const due = nextFill(rx, today);
  return !!due && (rx.done + 1 >= rx.fills || addDays(due > today ? due : today, rx.every) > validUntil(rx));
}

/**
 * The day this prescription stops giving anything: what it gives is used up, or its validity ends.
 * Counted from the day the next pick-up opens, so it stays put while that one is overdue. Once that
 * count is past with pick-ups still left, only the validity ends it.
 */
export function endsOn(rx: Rx, today: string): string {
  const left = rx.fills - rx.done;
  const covered = left > 0 ? addDays(dueDay(rx), rx.every * left) : addDays(rx.last ?? rx.from, rx.every);
  const until = validUntil(rx);
  return covered < until && !(left > 0 && covered < today) ? covered : until;
}

/** Days kept to get an appointment before the prescription ends. */
export const BOOK_LEAD_DAYS = 21;
export const bookPreset = (rx: Pick<Rx, 'id'>) => `rx-book:${rx.id}`;

/**
 * The day to book the next appointment, once at most one pick-up is left or the validity ends soon:
 * BOOK_LEAD_DAYS before it ends (endsOn), and not before tomorrow. Null otherwise.
 */
export function bookDay(rx: Rx, now: number): string | null {
  const today = dayOf(now);
  if (rx.fills - rx.done > 1 && !lapsed(rx, today) && !endsSoon(rx, today)) return null;
  const day = addDays(Date.parse(`${endsOn(rx, today)}T12:00:00`), -BOOK_LEAD_DAYS);
  const tomorrow = addDays(now, 1);
  return day > tomorrow ? day : tomorrow;
}

/**
 * A pick-up done on this day. Nothing changes when none is left. The validity is written down as it
 * stood before, so that pick-ups never move it.
 */
export const pickUp = (rx: Rx, day: string): Rx => (rx.done >= rx.fills ? rx : { ...rx, ...(rx.until ? {} : { autoUntil: validUntil(rx) }), done: rx.done + 1, last: day });

/**
 * What a pick-up may add to the stock, to be confirmed: the covered items sold by the box, with as
 * many boxes as the last time some were added (else one). `rest`: those counted without a box.
 */
export function pickBoxes(rx: Pick<Rx, 'items'>, items: Item[], moves: { itemId: string; reason: string; boxes?: number; at: number }[]): { lines: { item: Item; boxes: number }[]; rest: Item[] } {
  const covered = items.filter((i) => rx.items.includes(i.id));
  const last = (id: string) => moves.filter((m) => m.itemId === id && m.reason === 'restock' && m.boxes).sort((a, b) => b.at - a.at)[0]?.boxes ?? 1;
  return { lines: covered.filter((i) => i.box?.size).map((item) => ({ item, boxes: Math.min(MAX_BOXES, last(item.id)) })), rest: covered.filter((i) => !i.box?.size) };
}
export const MAX_BOXES = 99;
/** The units last added by hand, as typed text; '' the first time. */
export const lastUnits = (itemId: string, moves: { itemId: string; reason: string; delta: number; at: number }[]): string =>
  String(moves.filter((m) => m.itemId === itemId && m.reason === 'restock').sort((a, b) => b.at - a.at)[0]?.delta ?? '');

/** The day this item runs out at its current use, or null when unknown. */
export function runOutDay(item: Item, entries: Entry[], moves: StockMove[], now: number): string | null {
  const { runOutAt } = status(resolveItem(item, entries, moves, now), now);
  return runOutAt === null ? null : dayOf(Math.max(now, runOutAt));
}

export type Fill = { rx: Rx; due: string };
export type Trip = {
  /** The day to go: everything in `fills` can be picked up. */
  day: string;
  fills: Fill[];
  /** Covered items that run out before that day. */
  short: Item[];
};

/**
 * One trip for the next pick-ups: those opening within GROUP_DAYS of the first go together, on
 * the day the last of them opens. It never waits past the day a covered item runs out, unless
 * nothing can be picked up sooner.
 */
export function planTrip(list: Rx[], items: Item[], entries: Entry[], moves: StockMove[], now: number): Trip | null {
  const today = dayOf(now);
  const all = list
    .flatMap((rx): Fill[] => {
      const due = nextFill(rx, today);
      return due ? [{ rx, due }] : [];
    })
    .sort((a, b) => a.due.localeCompare(b.due) || a.rx.id.localeCompare(b.rx.id));
  if (!all.length) return null;
  const first = all[0].due;
  const end = addDays(first, GROUP_DAYS);
  let fills = all.filter((f) => f.due <= end || f.due <= today);
  const outs = (of: Fill[]) =>
    items.flatMap((item) => {
      if (!of.some((f) => f.rx.items.includes(item.id))) return [];
      const day = runOutDay(item, entries, moves, now);
      return day ? [{ item, day }] : [];
    });
  const later = (a: string, b: string) => (a > b ? a : b);
  const soonest = outs(fills).map((o) => o.day).sort()[0];
  if (soonest && soonest < fills[fills.length - 1].due) {
    const limit = later(later(soonest, first), today);
    fills = fills.filter((f) => f.due <= limit);
  }
  // Nor past the last day one of them is valid.
  while (fills.length > 1 && fills[fills.length - 1].due > fills.map((f) => validUntil(f.rx)).sort()[0]) fills = fills.slice(0, -1);
  const day = later(fills[fills.length - 1].due, today);
  return { day, fills, short: outs(fills).filter((o) => o.day < day).map((o) => o.item) };
}

/** Is the trip close enough to be on Today: a week ahead, or earlier when one of them asks for more notice. */
export const tripShown = (trip: Trip, now: number) => trip.day <= addDays(now, Math.max(GROUP_DAYS, ...trip.fills.map((f) => f.rx.lead ?? 0)));

/**
 * The push for the trip: on its day, and once before it when one of its prescriptions asks for
 * notice (`ahead`). One each per group, however many days it waits.
 */
export function tripToday(list: Rx[], items: Item[], entries: Entry[], moves: StockMove[], now: number): { key: string; trip: Trip; ahead: boolean } | null {
  const trip = planTrip(list, items, entries, moves, now);
  if (!trip) return null;
  const ahead = trip.day !== dayOf(now);
  if (ahead && trip.day > addDays(now, Math.max(0, ...trip.fills.map((f) => f.rx.lead ?? 0)))) return null;
  const { rx, due } = trip.fills[trip.fills.length - 1];
  return { key: `rx:${rx.id}:${due}${ahead ? ':ahead' : ''}`, trip, ahead };
}
