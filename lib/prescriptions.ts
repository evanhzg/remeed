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
};

export const DEFAULT_EVERY = 28;
export const MAX_FILLS = 24;
export const MAX_EVERY = 366;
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
    });
  }
  return out;
}

/** The day the next pick-up opens, or null when none is left. */
export function nextFill(rx: Rx): string | null {
  if (rx.done >= rx.fills) return null;
  return rx.done > 0 && rx.last ? addDays(rx.last, rx.every) : rx.from;
}

/** Days kept to get an appointment before the last pick-up is used up. */
export const BOOK_LEAD_DAYS = 21;
export const bookPreset = (rx: Pick<Rx, 'id'>) => `rx-book:${rx.id}`;

/**
 * The day to book the next appointment, once at most one pick-up is left: BOOK_LEAD_DAYS before
 * what it gives is used up, and not before tomorrow. Null while there are more.
 */
export function bookDay(rx: Rx, now: number): string | null {
  if (rx.fills - rx.done > 1) return null;
  const last = nextFill(rx) ?? rx.last ?? rx.from;
  const day = addDays(last, rx.every - BOOK_LEAD_DAYS);
  const tomorrow = addDays(now, 1);
  return day > tomorrow ? day : tomorrow;
}

/** A pick-up done on this day. Nothing changes when none is left. */
export const pickUp = (rx: Rx, day: string): Rx => (rx.done >= rx.fills ? rx : { ...rx, done: rx.done + 1, last: day });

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
      const due = nextFill(rx);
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
  const day = later(fills[fills.length - 1].due, today);
  return { day, fills, short: outs(fills).filter((o) => o.day < day).map((o) => o.item) };
}

/** The push for the trip, on its day and not before: one per group, however many days it waits. */
export function tripToday(list: Rx[], items: Item[], entries: Entry[], moves: StockMove[], now: number): { key: string; trip: Trip } | null {
  const trip = planTrip(list, items, entries, moves, now);
  if (!trip || trip.day !== dayOf(now)) return null;
  const { rx, due } = trip.fills[trip.fills.length - 1];
  return { key: `rx:${rx.id}:${due}`, trip };
}
