// Reminders ↔ stock: taking a dose takes it out of the stock, exactly once per
// occurrence, and can be undone. Pure functions over plain arrays, unit-tested;
// the stores (lib/store.ts) and the circle view call them so both always agree.

import { dayKey } from './diabetes';
import { doseToUnits, type Details, typeOf } from './itemTypes';
import type { Entry } from './diabetes';
import { listKindFor } from './lists';
import type { Item } from './predict';
import { lowStock, rxDue } from './upcoming';
import { learnable, logDone } from './reminderLearn';
import { addAnswer, backed, consumes, doneOn, hasAt, isRoutine, nextRoutine, parseTime, type Reminder, startOfDay, weekdaysOf } from './reminders';
import type { Move } from './store';

export { doseToUnits };

const pad = (n: number) => String(n).padStart(2, '0');
const DAY = 86_400_000;
const MAX_MOVES = 2000;

/** 'YYYY-MM-DD HH:mm', local: names one occurrence of a reminder, whatever the time zone or DST. */
export function occurrenceKey(ts: number): string {
  const d = new Date(ts);
  return `${dayKey(d)} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** The occurrence a "done" now stands for: today's ring of a routine, the moment of a timed one, the due day of a dated one. */
export function occurrenceOf(r: Reminder, now: number): number | null {
  if (isRoutine(r)) return nextRoutine(r, now);
  if (hasAt(r)) return Date.parse(r.at!);
  const time = parseTime(r.time);
  const day = r.nextDue ? startOfDay(r.nextDue) : startOfDay(now);
  return time ? new Date(day).setHours(time[0], time[1], 0, 0) : day;
}

/**
 * "Fait": what changes on the reminder, and what it takes from the stock (for which occurrence).
 * `at` is the time it counts for (the ring's, when it answers an earlier day's), `now` when it was
 * really done: that is what the habit is learnt from (reminderLearn.ts). `ring`: the day it answers
 * and the clock there, for a server, which isn't on the phone's.
 */
export function planDone(r: Reminder, at: number, now = at, ring?: { day: string; off: number }): { patch: Partial<Reminder>; use: Omit<Use, 'id'> | null } {
  // A ring caught up hours later says nothing of the habit.
  const habit = learnable(r) && now - at <= 3 * 3_600_000;
  const patch: Partial<Reminder> = { ...doneOn(r, at), ...(habit ? { doneLog: logDone(r.doneLog, now) } : {}) };
  if (isRoutine(r)) {
    patch.answers = addAnswer(r.answers?.filter((a) => backed(r, a)), {
      day: ring?.day ?? dayKey(new Date(at)),
      at: patch.lastDone!,
      off: ring?.off ?? new Date(at).getTimezoneOffset(),
      // More than a moment after what it counts for.
      ...(now - at > 60_000 ? { late: true } : {}),
    });
    // Catching up an earlier ring doesn't take back that today's is done.
    if (r.lastDone && Date.parse(r.lastDone) > at) patch.lastDone = r.lastDone;
  }
  const when = consumes(r) ? occurrenceOf(r, at) : null;
  const use = when === null ? null : { itemId: r.itemId!, uses: r.uses!, reminderId: r.id, occurrence: occurrenceKey(when), at };
  return { patch, use };
}

/* ---------- Dose → stock units ---------- */

/** What an intake of this medication takes from the stock; `exact` is false when the dose can't be converted (1 is used). */
export function intakeUses(d: Pick<Details, 'dose' | 'doseUnit' | 'strength'>, stockUnit: string): { uses: number; exact: boolean } {
  const n = doseToUnits(d, stockUnit);
  return n === null ? { uses: 1, exact: false } : { uses: n, exact: true };
}

/** Persist migration: intake reminders made before the link get their item and use, from the item's details. */
export function linkIntakes(reminders: Reminder[], items: Item[]): Reminder[] {
  return reminders.map((r) => {
    if (r.itemId || r.uses) return r;
    const m = /^med:(.+):(\d{1,2}:\d{2})$/.exec(r.preset ?? '');
    const item = m && items.find((i) => i.id === m[1]);
    if (!item) return r;
    return { ...r, itemId: item.id, uses: intakeUses(item.details ?? {}, item.unit).uses };
  });
}

/* ---------- Once per occurrence ---------- */

/** Stock after taking `uses`: never below 0; `short` is what the stock could not give. */
export function applyUse(qty: number, uses: number): { qty: number; short: number } {
  const left = Math.max(0, Math.round((qty - uses) * 1000) / 1000);
  const short = Math.max(0, Math.round((uses - Math.max(0, qty)) * 1000) / 1000);
  return { qty: left, short };
}

export const findUse = (moves: Move[], reminderId: string, occurrence: string) =>
  moves.find((m) => m.reason === 'use' && m.reminderId === reminderId && m.occurrence === occurrence);

/** A reminder rings once a day: its use of that day, whatever time it was set to then. */
export const findUseOnDay = (moves: Move[], reminderId: string, day: string) =>
  moves.find((m) => m.reason === 'use' && m.reminderId === reminderId && m.occurrence?.slice(0, 10) === day);

/** The stock was counted since `at`: the count already has what was taken then. */
export const countedSince = (moves: Move[], itemId: string, at: number) => moves.some((m) => m.itemId === itemId && m.reason === 'correct' && m.at > at);

/**
 * Is what this ring took already out of the quantity? Yes after a later correction, or when the
 * item's quantity was written covering it (`coveredTo`, which a server has without the moves).
 */
export const alreadyCounted = (items: Item[], moves: Move[], itemId: string, at: number) =>
  countedSince(moves, itemId, at) || (items.find((i) => i.id === itemId)?.coveredTo ?? 0) > at;

export type Use = { id: string; itemId: string; uses: number; reminderId?: string; occurrence?: string; at: number; listId?: string };
export type Planned = { items: Item[]; moves: Move[]; move: Move };

/** Takes `uses` from an item and records the move. Null when this occurrence is already counted or the item is gone. */
export function planUse(items: Item[], moves: Move[], u: Use): Planned | null {
  if (!(u.uses > 0)) return null;
  const item = items.find((i) => i.id === u.itemId);
  if (!item) return null;
  if (u.reminderId && u.occurrence && findUse(moves, u.reminderId, u.occurrence)) return null;
  const { qty, short } = applyUse(item.qty, u.uses);
  const move: Move = {
    id: u.id,
    itemId: u.itemId,
    delta: -u.uses,
    reason: 'use',
    at: u.at,
    ...(u.reminderId ? { reminderId: u.reminderId } : {}),
    ...(u.occurrence ? { occurrence: u.occurrence } : {}),
    ...(short ? { short } : {}),
  };
  return { items: items.map((i) => (i.id === item.id ? { ...i, qty } : i)), moves: [move, ...moves].slice(0, MAX_MOVES), move };
}

/** Undo: deletes the move and puts back what it really took. Null when there is no such move. */
export function planUndo(items: Item[], moves: Move[], match: { id: string } | { reminderId: string; occurrence: string }): { items: Item[]; moves: Move[]; move: Move } | null {
  const move = 'id' in match ? moves.find((m) => m.id === match.id) : findUse(moves, match.reminderId, match.occurrence);
  if (!move) return null;
  const back = Math.max(0, -move.delta - (move.short ?? 0));
  return {
    items: items.map((i) => (i.id === move.itemId ? { ...i, qty: Math.round((i.qty + back) * 1000) / 1000 } : i)),
    moves: moves.filter((m) => m.id !== move.id),
    move,
  };
}

/* ---------- What the item screen shows ---------- */

export type IntakeState = 'taken' | 'due' | 'late';
export type Intake = { reminder: Reminder; time: string; state: IntakeState; occurrence: string };

/** Today's intakes of an item, by time, each taken (a use move for today's occurrence), still due, or late. */
export function todaysIntakes(reminders: Reminder[], moves: Move[], itemId: string, now: number): Intake[] {
  const out: Intake[] = [];
  for (const r of reminders) {
    if (!r.enabled || !consumes(r) || r.itemId !== itemId || !isRoutine(r)) continue;
    const at = nextRoutine(r, now);
    if (at === null || startOfDay(at) !== startOfDay(now)) continue;
    const occurrence = occurrenceKey(at);
    const taken = !!findUseOnDay(moves, r.id, occurrence.slice(0, 10));
    out.push({ reminder: r, time: r.time!, occurrence, state: taken ? 'taken' : now >= at ? 'late' : 'due' });
  }
  return out.sort((a, b) => a.time.localeCompare(b.time));
}

export const STALE_DAYS = 3;

/** The most days between two rings: on chosen days of the week, the longest gap between them. */
function longestWait(r: Reminder): number {
  const days = weekdaysOf(r);
  if (!days.length) return Math.round(r.everyDays ?? 1);
  return Math.max(...days.map((d, i) => (days[(i + 1) % days.length] - d + 7) % 7 || 7));
}

/**
 * Days since the last ticked intake, when the item has intake reminders and none was ticked for
 * STALE_DAYS (more for a treatment taken every few days). Null when all is fine or nothing to say.
 * The stock is never corrected by itself: the person is only asked to check the count.
 */
export function staleIntakeDays(item: Item, reminders: Reminder[], moves: Move[], now: number): number | null {
  if (typeOf(item) !== 'medication') return null;
  const mine = reminders.filter((r) => r.enabled && consumes(r) && r.itemId === item.id && isRoutine(r));
  if (!mine.length) return null;
  const end = item.details?.endDate;
  if (end && end < dayKey(new Date(now))) return null;
  const every = Math.max(1, ...mine.map(longestWait));
  const lastUse = moves.reduce((best, m) => (m.itemId === item.id && m.reason === 'use' && m.reminderId ? Math.max(best, m.at) : best), 0);
  const since = Math.max(lastUse, item.createdAt ?? 0);
  const days = Math.floor((now - since) / DAY);
  return days >= STALE_DAYS + every - 1 ? days : null;
}

/** Where a move came from, for the history: a reminder's time, a pack, a list. */
export type MoveSource = { kind: 'reminder'; time?: string } | { kind: 'pack' } | { kind: 'list'; name?: string };

export function moveSource(m: Move, reminders: Reminder[], listName: (id: string) => string | undefined): MoveSource | null {
  if (m.reminderId) return { kind: 'reminder', time: reminders.find((r) => r.id === m.reminderId)?.time ?? m.occurrence?.slice(11) };
  if (m.listId) return { kind: 'list', name: listName(m.listId) };
  if (m.pack) return { kind: 'pack' };
  return null;
}

/* ---------- Pharmacy trip ---------- */

export type TripLine = { item: Item; why: 'low' | 'rx' };

/** Pharmacy items to buy: low on stock, or with a prescription to renew. One line per item (low first). */
export function tripItems(items: Item[], entries: Entry[], moves: Move[], now: number): TripLine[] {
  const out: TripLine[] = [];
  for (const item of items) {
    if (listKindFor(typeOf(item), item.name) !== 'pharmacy') continue;
    if (lowStock(item, entries, moves, now)) out.push({ item, why: 'low' });
    else if (rxDue(item, now)) out.push({ item, why: 'rx' });
  }
  return out;
}

export const TRIP_PRESET = 'pharmacy-trip';
