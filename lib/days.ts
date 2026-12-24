// The day: the evening wrap-up and the closed days. Pure: the store is
// daysStore.ts, the synced record settings/days ({ closed, doses }); the push
// function reads it too (lib/dayPush.ts), on the person's own wall clock.

import { classify, dayKey, type Entry, type Settings } from './diabetes';
import type { Item } from './predict';
import { changeDue, CHECK_IN, hasAt, isRoutine, nextRoutine, parseTime, type Reminder, type Resolved, startOfDay } from './reminders';

/** Closed days kept (local ISO dates). */
export const KEEP_CLOSED = 400;
/** Days of dose counts kept: two weeks are compared, the rest is margin. */
export const KEEP_DOSES = 60;
/** The wrap-up shows from this hour until midnight. */
export const WRAP_FROM_HOUR = 19;
/** A dose noted this long after its time still counts as on time. */
export const ON_TIME_MS = 2 * 3_600_000;

/** A check-in (care.ts Check), as much as is read here: the push function has no care.ts. */
type Check = { at: string; values: Record<string, number> };

/** One day's doses: how many were due, noted, and noted within ON_TIME_MS of their time. */
export type DoseDay = { planned: number; taken: number; onTime: number };
export type Days = { closed: string[]; doses?: Record<string, DoseDay> };

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const isDayKey = (s: unknown): s is string => typeof s === 'string' && DAY_RE.test(s);
const count = (n: unknown) => (typeof n === 'number' && Number.isFinite(n) && n >= 0 ? Math.round(n) : 0);

function trimDoses(doses: Record<string, DoseDay>): Record<string, DoseDay> {
  const keys = Object.keys(doses).sort().slice(-KEEP_DOSES);
  return Object.fromEntries(keys.map((k) => [k, doses[k]]));
}

/** A valid record from whatever was saved; null when there is none. */
export function cleanDays(raw: unknown): Days | null {
  const r = raw as Partial<Days> | null;
  if (!r || typeof r !== 'object' || !Array.isArray(r.closed)) return null;
  const closed = [...new Set(r.closed.filter(isDayKey))].sort().slice(-KEEP_CLOSED);
  const out: Days = { closed };
  if (r.doses && typeof r.doses === 'object') {
    const doses: Record<string, DoseDay> = {};
    for (const [day, v] of Object.entries(r.doses)) {
      if (!isDayKey(day) || !v || typeof v !== 'object') continue;
      const planned = count(v.planned);
      const taken = Math.min(planned, count(v.taken));
      doses[day] = { planned, taken, onTime: Math.min(taken, count(v.onTime)) };
    }
    if (Object.keys(doses).length) out.doses = trimDoses(doses);
  }
  return out;
}

const EMPTY: Days = { closed: [] };

export const isClosed = (d: Days | null | undefined, day: string) => !!d?.closed.includes(day);

/** The day closed; the oldest fall off past KEEP_CLOSED. */
export function closeDay(d: Days | null, day: string): Days {
  const closed = [...new Set([...(d?.closed ?? []), day])].sort().slice(-KEEP_CLOSED);
  return { ...d, closed };
}

export function reopenDay(d: Days | null, day: string): Days {
  return { ...d, closed: (d?.closed ?? []).filter((x) => x !== day) };
}

/** The record with this day's dose count; the same object when nothing changed (no needless sync). */
export function withDoses(d: Days | null, day: string, tally: DoseDay): Days {
  const cur = d?.doses?.[day];
  if (cur && cur.planned === tally.planned && cur.taken === tally.taken && cur.onTime === tally.onTime) return d!;
  // A day without any dose and nothing noted before: nothing to keep.
  if (!cur && tally.planned === 0) return d ?? EMPTY;
  return { closed: d?.closed ?? [], doses: trimDoses({ ...d?.doses, [day]: tally }) };
}

/**
 * The account's record over this device's: its closed days (a day reopened elsewhere stays reopened),
 * and every day's dose count, the account's first, so a count made here before the first sync stays.
 */
export function mergeDays(local: Days | null, remote: Days): Days {
  const doses = { ...local?.doses, ...remote.doses };
  return Object.keys(doses).length ? { closed: remote.closed, doses: trimDoses(doses) } : { closed: remote.closed };
}

/* ---------- Doses ---------- */

/** A dose: a routine that is a medication (insulin, an intake linked to the stock), not a glucose check or the check-in. */
export const isDose = (r: Pick<Reminder, 'kind' | 'time' | 'at' | 'itemId' | 'preset'>) =>
  isRoutine(r) && r.kind !== 'check' && r.preset !== CHECK_IN && (r.kind === 'basal' || !!r.itemId || (r.preset ?? '').startsWith('med:'));

export type DosesToday = DoseDay & {
  /** "Not this time". */
  skipped: number;
  /** Its time has passed and it isn't noted. */
  open: number;
  /** Still to come today. */
  pending: number;
};

/** When a done dose was noted: its "done" today, or the first basal dose logged that day. */
function notedAt(r: Resolved, entries: Entry[], day: string): number | null {
  if (r.lastDone && dayKey(r.lastDone) === day) return Date.parse(r.lastDone);
  if (r.kind === 'basal') {
    const at = entries.filter((e) => e.kind === 'insulin' && e.insulin === 'basal' && dayKey(e.at) === day).map((e) => Date.parse(e.at));
    if (at.length) return Math.min(...at);
  }
  return null;
}

/** Today's doses, from the reminders resolved now (remindersStore useResolvedReminders). */
export function dosesToday(resolved: Resolved[], now: number, entries: Entry[] = []): DosesToday {
  const today = startOfDay(now);
  const day = dayKey(new Date(now));
  const out: DosesToday = { planned: 0, taken: 0, onTime: 0, skipped: 0, open: 0, pending: 0 };
  for (const r of resolved) {
    if (!isDose(r) || r.missed || r.dueAt === null || startOfDay(r.dueAt) !== today) continue;
    out.planned++;
    if (r.state === 'done' && r.skipped) out.skipped++;
    else if (r.state === 'done') {
      out.taken++;
      const at = notedAt(r, entries, day);
      if (at === null || at - r.dueAt <= ON_TIME_MS) out.onTime++;
    } else if (r.state === 'overdue') out.open++;
    else out.pending++;
  }
  return out;
}

export const tallyOf = (d: DosesToday): DoseDay => ({ planned: d.planned, taken: d.taken, onTime: d.onTime });

/* ---------- The evening wrap-up ---------- */

/** Something happened or was planned today: a log entry, a check-in, a reminder due today or done. */
export function dayHasSomething(input: { now: number; resolved: Resolved[]; entries?: Entry[]; checks?: Check[] }): boolean {
  const day = dayKey(new Date(input.now));
  const today = startOfDay(input.now);
  if (input.entries?.some((e) => dayKey(e.at) === day)) return true;
  if (input.checks?.some((c) => dayKey(c.at) === day)) return true;
  return input.resolved.some((r) => (r.dueAt !== null && startOfDay(r.dueAt) === today) || (!!r.lastDone && dayKey(r.lastDone) === day));
}

/**
 * The wrap-up's hours, local time: from WRAP_FROM_HOUR to midnight, or from the evening push
 * when the person set it earlier (an afternoon time, not a morning one), so the push finds it.
 */
export function wrapShown(now: number, evening?: string | null): boolean {
  const d = new Date(now);
  const minutes = d.getHours() * 60 + d.getMinutes();
  const pick = parseTime(evening ?? undefined);
  const from = pick && pick[0] >= 12 ? Math.min(WRAP_FROM_HOUR * 60, pick[0] * 60 + pick[1]) : WRAP_FROM_HOUR * 60;
  return minutes >= from;
}

export type GlucoseDay = { tir: number; avg: number; count: number };

/** Time in range of one day's readings (manual and sensor), with their average. Null without any. */
export function glucoseOn(entries: Entry[], day: string, s: Settings): GlucoseDay | null {
  const g = entries.filter((e) => e.kind === 'glucose' && dayKey(e.at) === day);
  if (!g.length) return null;
  const inRange = g.filter((e) => classify(e.value, s) === 'in').length;
  return { tir: Math.round((100 * inRange) / g.length), avg: g.reduce((a, e) => a + e.value, 0) / g.length, count: g.length };
}

/** The day's mood, 1 to 5: the average of its check-ins, null when none noted it. */
export function moodOn(checks: Check[], day: string): number | null {
  const v = checks.filter((c) => dayKey(c.at) === day && typeof c.values.mood === 'number').map((c) => c.values.mood);
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
}

export type FirstTomorrow = { id: string; title: string; /** Epoch ms, or null for something due all day. */ at: number | null };

/** Tomorrow's first reminder: the earliest with a time, else one due during the day. */
export function firstTomorrow(reminders: Reminder[], now: number, items: Item[] = []): FirstTomorrow | null {
  const d = new Date(startOfDay(now));
  d.setDate(d.getDate() + 1);
  const tomorrow = d.getTime();
  const day = dayKey(d);
  const timed: FirstTomorrow[] = [];
  const allDay: FirstTomorrow[] = [];
  for (const r of reminders) {
    if (!r.enabled) continue;
    if (r.kind === 'change') {
      const at = changeDue(items.find((i) => i.id === r.itemId));
      if (at !== null && startOfDay(at) === tomorrow) timed.push({ id: r.id, title: r.title, at });
    } else if (hasAt(r)) {
      const at = Date.parse(r.at!);
      if (startOfDay(at) === tomorrow) timed.push({ id: r.id, title: r.title, at });
    } else if (isRoutine(r)) {
      const at = nextRoutine(r, tomorrow);
      if (at !== null && startOfDay(at) === tomorrow) timed.push({ id: r.id, title: r.title, at });
    } else if (r.nextDue === day) {
      const time = parseTime(r.time);
      if (time) timed.push({ id: r.id, title: r.title, at: new Date(tomorrow).setHours(time[0], time[1], 0, 0) });
      else allDay.push({ id: r.id, title: r.title, at: null });
    }
  }
  timed.sort((a, b) => a.at! - b.at!);
  return timed[0] ?? allDay[0] ?? null;
}
