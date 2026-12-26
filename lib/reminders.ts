// Reminders without a server: pure scheduling + an .ics export so the phone's
// own calendar sends the notifications. No I/O here, fully unit-tested.

import { dayKey, type Entry } from './diabetes';
import { DAY_MS, type Item } from './predict';
import { basalTitle } from './pump';

export type ReminderKind = 'basal' | 'check' | 'change' | 'appointment' | 'custom';

export type Reminder = {
  id: string;
  kind: ReminderKind;
  title: string;
  /** Its own drawn icon (lib/icons); none = its kind's, or its stock item's. */
  icon?: string;
  /** Routine reminders ring at this local time, 'HH:mm'. */
  time?: string;
  /** Repeat every N days (routines default to 1; dated reminders without it are one-off). */
  everyDays?: number;
  /** Only on these days of the week (0 = Sunday). `everyDays` is then 1: an older app rings it every day. */
  weekdays?: number[];
  /** Repeat every N calendar months (12 = yearly). `everyDays` or `everyWeeks` stay unset for this app and
   * `everyDays` holds about as many days, for an older one. */
  everyMonths?: number;
  /** The day of the month a monthly repeat keeps: 31 is the last day of a shorter month, then 31 again. */
  monthDay?: number;
  /** Next due day (dated reminders, YYYY-MM-DD) or first day of a routine. */
  nextDue?: string;
  /** Linked stock item: for kind 'change', or the item an intake takes from (see `uses`). */
  itemId?: string;
  /** Stock units removed each time it is marked done (needs `itemId`). */
  uses?: number;
  enabled: boolean;
  /** Rings again until it is done (see insist.ts). Only reminders with a set time. */
  insist?: boolean;
  /** Account ids of relatives told when it stays undone. They must still be in the circle, with this shared. */
  alert?: string[];
  /** Minutes after the ring at which they are told (insist.ts ALERT_CHOICES); none = ALERT_AFTER. */
  alertAfter?: number;
  /** The answer to one ring: "later" (`until`), or without `until`, "not this time". */
  later?: { day: string; until?: string };
  /** Last time it was marked done (ISO). */
  lastDone?: string;
  /** When it was really marked done, the last few times (ISO): what reminderLearn.ts learns the habit from. */
  doneLog?: string[];
  /** The rings answered "done", the last few: the day each was for, when it counts, and the clock then (UTC offset, minutes). */
  answers?: Answer[];
  /** Since when it rings as it is now set (ISO): nothing before that can have been missed. */
  since?: string;
  /** Which suggestion it came from, so it isn't offered twice. */
  preset?: string;
  /** A one-off timed appointment (kind 'appointment' or 'custom'): the exact moment, ISO. Not a routine. */
  at?: string;
  /** Length in minutes (calendar export), 30 when absent. */
  durationMin?: number;
  /** Repeat every N weeks: the next date is proposed once this one is past, never invented. */
  everyWeeks?: number;
  /** An appointment that isn't about health (work, personal): no visit to prepare or to note. */
  personal?: boolean;
  /** Who (e.g. 'Dr Martin'); `title` holds the kind of visit ('Psychiatre'). */
  practitioner?: string;
  place?: string;
  notes?: string;
  /** Where to find or book it (e.g. a Doctolib page). */
  link?: string;
  /** Whom it is for (lib/people.ts); none: its stock item's, else the main person. */
  for?: { id: string; name: string; color: string };
};

/** `late`: ticked well after the moment it counts for, so `at` says nothing of when it was really done. */
export type Answer = { day: string; at: string; off?: number; late?: boolean };

export const DOCTOLIB_URL = 'https://www.doctolib.fr/account/appointments';
export const DOCTOLIB_BOOK_URL = 'https://www.doctolib.fr/';
const HOUR_MS = 3_600_000;
export const DEFAULT_DURATION_MIN = 30;

export type State = 'overdue' | 'today' | 'soon' | 'later' | 'done' | 'unscheduled';

export type Resolved = Reminder & {
  state: State;
  /** Next (or current) occurrence, epoch ms; null when nothing to schedule yet. */
  dueAt: number | null;
  /** Whole days from today to dueAt (0 = today, negative = late). */
  days: number | null;
  /** Timed appointment already past with a repeat: the proposed next moment (epoch ms). */
  next?: number | null;
  /** "Not this time": nothing more today, though it wasn't done. */
  skipped?: boolean;
  /** "Later": when it rings again (epoch ms). */
  laterAt?: number;
  /** A basal reminder of someone on a pump. */
  pump?: boolean;
  /** An earlier ring still unanswered (epoch ms): a row of its own, next to the reminder's usual one. */
  missed?: number;
  /** Its ring is still to come while an earlier one is unanswered. */
  behind?: boolean;
};

export type Context = { now?: number; items?: Item[]; entries?: Entry[]; /** On an insulin pump: the long-acting reminder is the "basale" one. */ pump?: boolean };

/* ---------- Dates ---------- */

const pad = (n: number) => String(n).padStart(2, '0');

export function parseTime(time?: string): [number, number] | null {
  const m = /^(\d{1,2})[:h](\d{2})$/.exec((time ?? '').trim());
  if (!m || +m[1] > 23 || +m[2] > 59) return null;
  return [+m[1], +m[2]];
}

/** A timed appointment: has an exact moment. Such a reminder is never a routine, even with a time. */
/** Reminders made from a stock item (its change, its intakes): they go when the item goes. */
export const belongsTo = (r: Pick<Reminder, 'kind' | 'itemId' | 'preset'>, itemId: string) =>
  (r.kind === 'change' && r.itemId === itemId) || (r.preset ?? '').startsWith(`med:${itemId}:`);

/** Does marking it done take from the stock? */
export const consumes = (r: Pick<Reminder, 'kind' | 'itemId' | 'uses'>): boolean =>
  r.kind !== 'change' && !!r.itemId && !!r.uses && r.uses > 0;

export const hasAt = (r: Pick<Reminder, 'kind' | 'at'>) => (r.kind === 'appointment' || r.kind === 'custom') && !!r.at && !Number.isNaN(Date.parse(r.at));

export const isRoutine = (r: Pick<Reminder, 'time' | 'kind' | 'at'>) => r.kind !== 'change' && !hasAt(r) && parseTime(r.time) !== null;
/** Once, at a set moment ("call Marc on Friday at 9:00"): rings then, and stays late until done. */
export const isOnce = (r: Pick<Reminder, 'kind' | 'at'>) => r.kind === 'custom' && hasAt(r);

/**
 * "HH:MM" as it is typed: 9 → "09:", 930 → "09:30". It only adds the colon and the leading zero:
 * anything it can't place without dropping or moving a character ("25", "8 pm") is left as typed,
 * for normTime to read or refuse. Deleting never adds the colon back.
 */
export function typeTime(next: string, prev = ''): string {
  // Three digits then am/pm are h:mm: "130pm", typed (where it has become "13:0p") or pasted.
  // Only as the text grows: deleting a character never moves the others.
  const three = next.length > prev.length ? /^([1-9])(\d):?(\d)(\s*[ap].*)$/i.exec(next) : null;
  if (three) return `0${three[1]}:${three[2]}${three[3]}${three[4]}`;
  if (!/^[\d:h.]*$/i.test(next)) return next;
  const s = next.replace(/[h.]/gi, ':').replace(/:+/g, ':');
  // Typed with its own colon: "2:30".
  const own = /^(\d):(\d*)$/.exec(s);
  if (own) return `0${own[1]}:${own[2]}`;
  if (s.includes(':')) return s;
  // A first digit above 2 is an hour on its own.
  const d = s && +s[0] > 2 ? `0${s}` : s;
  if (d.length < 2 || d.length > 4 || +d.slice(0, 2) > 23) return s;
  if (d.length === 2) return next.length < prev.length ? d : `${d}:`;
  return `${d.slice(0, 2)}:${d.slice(2)}`;
}

/** About how many days a month lasts, to compare cycles. */
export const MONTH_DAYS = 30.44;
export const monthsOf = (r: Pick<Reminder, 'everyMonths'>): number => (r.everyMonths && r.everyMonths > 0 ? Math.round(r.everyMonths) : 0);
/** The chosen days of the week, in order (Sunday is 0); none when every day, or none, is chosen. */
export function weekdaysOf(r: Pick<Reminder, 'weekdays'>): number[] {
  const days = [...new Set((r.weekdays ?? []).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort();
  return days.length < 7 ? days : [];
}

/** Repeat cycle in days from everyMonths, everyWeeks or everyDays; 0 when it doesn't repeat. */
export function cycleDays(r: Pick<Reminder, 'everyDays' | 'everyWeeks' | 'everyMonths' | 'weekdays'>): number {
  if (monthsOf(r)) return Math.round(monthsOf(r) * MONTH_DAYS);
  if (weekdaysOf(r).length) return 1;
  if (r.everyWeeks && r.everyWeeks > 0) return Math.round(r.everyWeeks) * 7;
  return r.everyDays && r.everyDays > 0 ? Math.round(r.everyDays) : 0;
}

/** Local midnight of a day key or timestamp. */
export function startOfDay(d: string | number | Date): number {
  const date = typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) ? new Date(`${d}T00:00:00`) : new Date(d);
  date.setHours(0, 0, 0, 0);
  return date.getTime();
}

/** Calendar days from a to b (DST-safe). */
export function dayDiff(a: number, b: number): number {
  return Math.round((startOfDay(b) - startOfDay(a)) / DAY_MS);
}

export function addDays(day: string | number, n: number): string {
  const d = new Date(startOfDay(day));
  d.setDate(d.getDate() + n);
  return dayKey(d);
}

/** `n` months after a day, on `monthDay` (the day's own by default), or the month's last day. */
export function addMonthsTo(day: string | number, n: number, monthDay?: number): string {
  const d = new Date(startOfDay(day));
  const want = monthDay ?? d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() + n);
  d.setDate(Math.min(want, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()));
  return dayKey(d);
}

/**
 * The day of the month to keep, given the date the repeat stands on. An older app that moves the date
 * leaves `monthDay` behind: it counts only while the date is that day, or the end of a shorter month.
 */
function keptDay(r: Pick<Reminder, 'monthDay'>, on: number | string): number | undefined {
  if (!r.monthDay) return undefined;
  const d = new Date(typeof on === 'string' ? startOfDay(on) : on);
  const day = d.getDate();
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  return day === r.monthDay || (day === last && r.monthDay > day) ? r.monthDay : undefined;
}

type Grid = Pick<Reminder, 'everyDays' | 'everyMonths' | 'monthDay' | 'weekdays'>;

/** The first day of a repeat that starts on `anchor`, on or after `from` (both local midnights). */
export function gridDay(r: Grid, anchor: number, from: number): number {
  const days = weekdaysOf(r);
  if (days.length) {
    const d = new Date(Math.max(anchor, from));
    while (!days.includes(d.getDay())) d.setDate(d.getDate() + 1);
    return d.getTime();
  }
  if (anchor >= from) return anchor;
  const months = monthsOf(r);
  if (months) {
    let k = Math.max(0, Math.floor(dayDiff(anchor, from) / (31 * months)));
    const md = keptDay(r, anchor);
    let d = startOfDay(addMonthsTo(anchor, k * months, md));
    while (d < from) d = startOfDay(addMonthsTo(anchor, ++k * months, md));
    return d;
  }
  const every = Math.max(1, Math.round(r.everyDays ?? 1));
  const d = new Date(anchor);
  d.setDate(d.getDate() + Math.ceil(dayDiff(anchor, from) / every) * every);
  return d.getTime();
}

function at(day: number, time: [number, number]): number {
  const d = new Date(day);
  d.setHours(time[0], time[1], 0, 0);
  return d.getTime();
}

/* ---------- Scheduling ---------- */

/** Occurrence of a routine on or after `from`'s day (today's counts even if its time has passed). */
export function nextRoutine(r: Reminder, from: number): number | null {
  const time = parseTime(r.time);
  if (!time) return null;
  return at(gridDay(r, r.nextDue ? startOfDay(r.nextDue) : startOfDay(from), startOfDay(from)), time);
}

/** A dose taken this soon after yesterday's ring was yesterday's, even past midnight. */
const AFTER_MIDNIGHT_MS = 3 * HOUR_MS;

function autoDone(r: Reminder, occurrence: number, entries: Entry[]): boolean {
  if (r.kind === 'basal') {
    const day = dayKey(new Date(occurrence));
    const before = new Date(occurrence);
    before.setDate(before.getDate() - Math.max(1, Math.round(r.everyDays ?? 1)));
    // At 00:20, the dose of 23:30 must not count for tonight's too.
    const lastNights = (at: number) => at - before.getTime() <= AFTER_MIDNIGHT_MS && occurrence - at > AFTER_MIDNIGHT_MS;
    // `e.day` is the day it was logged for, where it was logged: after a flight, last evening's dose stays last evening's.
    return entries.some((e) => e.kind === 'insulin' && e.insulin === 'basal' && (e.day ?? dayKey(e.at)) === day && (e.auto || !lastNights(Date.parse(e.at))));
  }
  if (r.kind === 'check') {
    const from = occurrence - 60 * 60_000;
    const day = dayKey(new Date(occurrence));
    return entries.some((e) => e.kind === 'glucose' && Date.parse(e.at) >= from && dayKey(e.at) === day);
  }
  return false;
}

/** Logged since: the ring at `occurrence` is answered by the diabetes log, also when that is past midnight. */
export const coveredBy = (r: Reminder, occurrence: number, entries: Entry[]): boolean =>
  autoDone(r, occurrence, entries) ||
  ((r.kind === 'basal' || r.kind === 'check') &&
    entries.some((e) => (r.kind === 'basal' ? e.kind === 'insulin' && e.insulin === 'basal' : e.kind === 'glucose') && Date.parse(e.at) >= occurrence));

/* ---------- Which ring was answered ---------- */

/**
 * An answer counts only while `lastDone` backs it: an older version of the app takes a "done" back by
 * clearing `lastDone`, and leaves the answers it doesn't know.
 */
export const backed = (r: Pick<Reminder, 'lastDone'>, a: Answer) => !!r.lastDone && Date.parse(a.at) <= Date.parse(r.lastDone);

/**
 * Done for the ring of `day`. What the app marks is tied to that day, so a dose taken before a flight
 * doesn't count for the next one. A `lastDone` written without it (older versions, a relative, the
 * check-in) counts by its calendar day, and with `orLater` also when it is after the ring.
 */
export function ringDone(r: Pick<Reminder, 'answers' | 'lastDone'>, day: string, ring: number, orLater = false): boolean {
  if (r.answers?.some((a) => a.day === day && backed(r, a))) return true;
  if (!r.lastDone || r.answers?.some((a) => a.at === r.lastDone)) return false;
  return dayKey(r.lastDone) === day || (orLater && Date.parse(r.lastDone) >= ring);
}

/** "Not this time" for that ring. */
export const ringSkipped = (r: Pick<Reminder, 'later'>, day: string) => r.later?.day === day && !r.later.until;

/** The answers with this one added: one per day, the last few. */
export function addAnswer(list: Answer[] | undefined, answer: Answer): Answer[] {
  return [...(list ?? []).filter((a) => a.day !== answer.day), answer].sort((a, b) => a.day.localeCompare(b.day)).slice(-6);
}

/** The ring before today's (epoch ms): on its grid, or yesterday's without a first day. */
export function previousRing(r: Reminder, now: number): number | null {
  const time = parseTime(r.time);
  if (!time) return null;
  const today = startOfDay(now);
  const anchor = r.nextDue ? startOfDay(r.nextDue) : null;
  if (anchor !== null && anchor >= today) return null;
  const months = monthsOf(r);
  const days = weekdaysOf(r);
  if (months) {
    if (anchor === null) return null;
    let k = Math.floor(dayDiff(anchor, today) / (28 * months)) + 1;
    const md = keptDay(r, anchor);
    let day = startOfDay(addMonthsTo(anchor, k * months, md));
    while (day >= today && k > 0) day = startOfDay(addMonthsTo(anchor, --k * months, md));
    return at(day, time);
  }
  if (days.length) {
    const d = new Date(today);
    do d.setDate(d.getDate() - 1);
    while (!days.includes(d.getDay()));
    return anchor !== null && d.getTime() < anchor ? null : at(d.getTime(), time);
  }
  const every = Math.max(1, Math.round(r.everyDays ?? 1));
  const day = anchor === null ? addDays(today, -1) : addDays(anchor, Math.floor((dayDiff(anchor, today) - 1) / every) * every);
  return at(startOfDay(day), time);
}

/**
 * The earlier ring still unanswered: it stays on screen, late, until the next one is due, whatever
 * midnight says. Null for a glucose check or the check-in (nothing to catch up on).
 */
export function missedRing(r: Reminder, ctx: Context = {}): number | null {
  if (!r.enabled || !isRoutine(r) || r.kind === 'check' || r.preset === CHECK_IN || (r.kind === 'basal' && ctx.pump)) return null;
  const now = ctx.now ?? Date.now();
  if ((Math.round(r.everyDays ?? 1) > 1 || monthsOf(r)) && !r.nextDue) return null;
  const ring = previousRing(r, now);
  // Until the one after it is due.
  if (ring === null || nextRoutine(r, startOfDay(addDays(ring, 1)))! <= now) return null;
  const entries = ctx.entries ?? [];
  // It must have existed then. One saved before `since` was kept: only if something says so.
  const existed = r.since
    ? ring >= Date.parse(r.since)
    : !!r.nextDue || !!r.lastDone || (r.kind === 'basal' && entries.some((e) => e.kind === 'insulin' && e.insulin === 'basal' && Date.parse(e.at) < ring));
  if (!existed) return null;
  const day = dayKey(new Date(ring));
  if (ringDone(r, day, ring, true) || ringSkipped(r, day)) return null;
  if (r.kind === 'basal') {
    const justAfter = (e: Entry) => e.kind === 'insulin' && e.insulin === 'basal' && Date.parse(e.at) >= ring && Date.parse(e.at) - ring <= AFTER_MIDNIGHT_MS;
    if (autoDone(r, ring, entries) || entries.some(justAfter)) return null;
  }
  return ring;
}

/** The list with a late row for each ring still unanswered from before today. */
export function withMissed(list: Resolved[], ctx: Context = {}): Resolved[] {
  const now = ctx.now ?? Date.now();
  const missed = list.flatMap((r): Resolved[] => {
    const ring = missedRing(r, ctx);
    if (ring === null) return [];
    const { laterAt: _laterAt, skipped: _skipped, ...base } = r;
    return [{ ...base, state: 'overdue', dueAt: ring, days: dayDiff(now, ring), missed: ring }];
  });
  if (!missed.length) return list;
  const late = new Set(missed.map((r) => r.id));
  return sortResolved([...list.map((r) => (late.has(r.id) && r.dueAt !== null && r.dueAt > now ? { ...r, behind: true } : r)), ...missed]);
}

/**
 * The clock has changed zone since the last dose ticked or logged (a flight): worth saying next to
 * what is due, with the hours since when they are known (not for one ticked late). Null otherwise,
 * or after two days.
 */
export function zoneChange(r: Reminder, now: number, entries: Entry[] = []): { hours: number | null } | null {
  if (!isRoutine(r) || r.kind === 'check' || r.preset === CHECK_IN) return null;
  const marks: { at: string; off?: number; late?: boolean }[] = (r.answers ?? []).filter((a) => backed(r, a));
  if (r.kind === 'basal') marks.push(...entries.filter((e) => e.kind === 'insulin' && e.insulin === 'basal' && !e.auto));
  let last: (typeof marks)[number] | undefined;
  for (const m of marks) if (!last || Date.parse(m.at) > Date.parse(last.at)) last = m;
  if (!last || last.off === undefined) return null;
  const then = Date.parse(last.at);
  if (now - then > 48 * HOUR_MS || new Date(then).getTimezoneOffset() === last.off) return null;
  return { hours: last.late ? null : Math.max(0, Math.round((now - then) / HOUR_MS)) };
}

/** A reminder with all its moments moved, for the servers that compute on the phone's wall clock. */
export function shiftReminder(r: Reminder, shiftIso: (iso?: string) => string | undefined): Reminder {
  return {
    ...r,
    lastDone: shiftIso(r.lastDone),
    at: shiftIso(r.at),
    ...(r.since ? { since: shiftIso(r.since) } : {}),
    ...(r.answers ? { answers: r.answers.map((a) => ({ ...a, at: shiftIso(a.at)! })) } : {}),
    ...(r.later ? { later: { ...r.later, until: shiftIso(r.later.until) } } : {}),
  };
}

/** Proposed next moment of a repeating appointment: same wall-clock time (DST-safe), first one after `now`. */
export function nextAppointment(r: Reminder, now: number): number | null {
  const every = cycleDays(r);
  if (!hasAt(r) || !every) return null;
  const first = new Date(Date.parse(r.at!));
  const months = monthsOf(r);
  const d = new Date(first);
  let k = 0;
  do {
    if (months) {
      const [y, m, day] = addMonthsTo(first.getTime(), ++k * months, keptDay(r, first.getTime())).split('-').map(Number);
      d.setFullYear(y, m - 1, day);
    } else d.setDate(d.getDate() + every);
  } while (d.getTime() <= now);
  return d.getTime();
}

/** The change cycle of a stock item, from its own data (see predict.ts). */
export function changeDue(item: Item | undefined): number | null {
  if (!item?.changeEveryDays || !item.lastChangedAt) return null;
  return item.lastChangedAt + item.changeEveryDays * DAY_MS;
}

export function resolve(r: Reminder, ctx: Context = {}): Resolved {
  const now = ctx.now ?? Date.now();
  const today = startOfDay(now);
  let dueAt: number | null;
  let r2 = r.kind === 'basal' ? { ...r, title: basalTitle(r.title, !!ctx.pump), pump: ctx.pump } : r;

  if (r.kind === 'change') {
    const item = ctx.items?.find((i) => i.id === r.itemId);
    dueAt = changeDue(item);
    r2 = { ...r, everyDays: item?.changeEveryDays, title: r.title || item?.name || '' };
  } else if (isRoutine(r)) {
    dueAt = nextRoutine(r, now);
    if (dueAt !== null && startOfDay(dueAt) === today) {
      const done = ringDone(r, dayKey(new Date(dueAt)), dueAt) || autoDone(r, dueAt, ctx.entries ?? []);
      if (done) return { ...r2, state: 'done', dueAt, days: 0 };
      const answer = r.later?.day === dayKey(new Date(dueAt)) ? r.later : undefined;
      if (answer && !answer.until) return { ...r2, state: 'done', skipped: true, dueAt, days: 0 };
      const laterAt = answer ? Date.parse(answer.until!) : 0;
      return { ...r2, state: now >= dueAt ? 'overdue' : 'today', dueAt, days: 0, ...(laterAt > now ? { laterAt } : {}) };
    }
  } else if (isOnce(r)) {
    const when = Date.parse(r.at!);
    const days = dayDiff(now, when);
    const day = dayKey(new Date(when));
    if (r.lastDone && Date.parse(r.lastDone) >= when - HOUR_MS) return { ...r2, state: 'done', dueAt: when, days };
    if (r.later?.day === day && !r.later.until) return { ...r2, state: 'done', skipped: true, dueAt: when, days };
    const laterAt = r.later?.day === day && r.later.until ? Date.parse(r.later.until) : 0;
    // Not done by itself: late until it is marked done.
    return { ...r2, state: now >= when ? 'overdue' : days === 0 ? 'today' : days === 1 ? 'soon' : 'later', dueAt: when, days, ...(laterAt > now ? { laterAt } : {}) };
  } else if (hasAt(r)) {
    const when = Date.parse(r.at!);
    const days = dayDiff(now, when);
    // Late only an hour after it began: then it is over, done by itself, or (when it repeats) the next one is offered.
    if (now > when + HOUR_MS) {
      const next = nextAppointment(r, now);
      return next === null ? { ...r2, state: 'done', dueAt: when, days } : { ...r2, state: 'overdue', dueAt: when, days, next };
    }
    return { ...r2, state: days === 0 ? 'today' : days === 1 ? 'soon' : 'later', dueAt: when, days };
  } else {
    dueAt = r.nextDue ? startOfDay(r.nextDue) : null;
  }

  if (dueAt === null) return { ...r2, state: 'unscheduled', dueAt: null, days: null };
  const days = dayDiff(now, dueAt);
  // A device change has a precise time; dated reminders are due all day.
  const late = r.kind === 'change' ? now >= dueAt : days < 0;
  const state: State = late ? 'overdue' : days === 0 ? 'today' : days === 1 ? 'soon' : 'later';
  return { ...r2, state, dueAt, days };
}

const RANK: Record<State, number> = { overdue: 0, today: 1, soon: 2, later: 3, unscheduled: 4, done: 5 };

const sortResolved = (list: Resolved[]) => list.sort((a, b) => RANK[a.state] - RANK[b.state] || (a.dueAt ?? Infinity) - (b.dueAt ?? Infinity));

export function resolveAll(list: Reminder[], ctx: Context = {}): Resolved[] {
  return sortResolved(list.filter((r) => r.enabled).map((r) => resolve(r, ctx)));
}

/** What the Today card shows: late, due today, and changes due tomorrow (to prepare). */
export const needsAttention = (r: Resolved) =>
  r.state === 'overdue' || r.state === 'today' || (r.state === 'soon' && (r.kind === 'change' || hasAt(r)));

/** Patch for "done" on a dated reminder: next = done day + cycle, or off if one-off. */
export function doneOn(r: Reminder, when: number): Partial<Reminder> {
  const lastDone = new Date(when).toISOString();
  // A routine comes back by itself; a reminder once stays, done, with the past ones.
  if (isRoutine(r) || isOnce(r)) return { lastDone };
  if (hasAt(r)) {
    const next = nextAppointment(r, when);
    return next === null ? { lastDone, enabled: false } : { lastDone, at: new Date(next).toISOString() };
  }
  const every = cycleDays(r);
  const months = monthsOf(r);
  // By the month or the weekday it stays on its own days: the next one after what was done.
  if (months || weekdaysOf(r).length) {
    const done = dayKey(new Date(when));
    const base = r.nextDue ?? done;
    const after = base > done ? base : done;
    if (!months) return { lastDone, nextDue: dayKey(new Date(gridDay(r, startOfDay(base), startOfDay(addDays(after, 1))))) };
    let k = 1;
    const md = keptDay(r, base);
    let next = addMonthsTo(base, months, md);
    while (next <= after) next = addMonthsTo(base, ++k * months, md);
    return { lastDone, nextDue: next };
  }
  if (every > 0) return { lastDone, nextDue: addDays(when, every) };
  return { lastDone, enabled: false };
}

/* ---------- Suggestions ---------- */

/** The evening reminder to check in. Its title says nothing of what is followed: it shows on a locked phone. */
export const CHECK_IN = 'check-in';

export type Preset = Omit<Reminder, 'id' | 'enabled' | 'title'> & {
  preset: string;
  title: { fr: string; en: string };
  /** Offered only with one of these conditions ('checks': once there is something to check in). Absent: to everyone. */
  only?: readonly string[];
};

/** The suggestions that make sense for what someone follows. `conditions` null: they haven't said. */
export function presetsFor(conditions: readonly string[] | null, has: { diabetes: boolean; checks: boolean }): Preset[] {
  return PRESETS.filter(({ only }) => {
    if (!only) return true;
    if (only.includes('checks')) return has.checks;
    if (only.includes('diabetes')) return has.diabetes;
    return !!conditions?.some((c) => only.includes(c));
  });
}

export const PRESETS: Preset[] = [
  { preset: 'basal', kind: 'basal', time: '21:00', everyDays: 1, title: { fr: 'Insuline lente', en: 'Basal insulin' }, only: ['diabetes'] },
  { preset: 'check-morning', kind: 'check', time: '08:00', everyDays: 1, title: { fr: 'Glycémie du matin', en: 'Morning glucose' }, only: ['diabetes'] },
  { preset: 'check-bedtime', kind: 'check', time: '22:30', everyDays: 1, title: { fr: 'Glycémie du coucher', en: 'Bedtime glucose' }, only: ['diabetes'] },
  { preset: CHECK_IN, kind: 'custom', time: '20:30', everyDays: 1, link: '/check', title: { fr: 'Faire le point', en: 'Check in' }, only: ['checks'] },
  { preset: 'gp', kind: 'appointment', everyDays: 365, everyMonths: 12, title: { fr: 'Médecin traitant', en: 'Family doctor' } },
  { preset: 'psychiatrist', kind: 'appointment', title: { fr: 'Psychiatre', en: 'Psychiatrist' }, only: ['depression', 'anxiety', 'bipolar', 'adhd'] },
  { preset: 'psychologist', kind: 'appointment', title: { fr: 'Psychologue', en: 'Psychologist' }, only: ['depression', 'anxiety', 'bipolar', 'pain', 'sleep'] },
  { preset: 'cardiologist', kind: 'appointment', everyDays: 365, everyMonths: 12, title: { fr: 'Cardiologue', en: 'Cardiologist' }, only: ['heart', 'hypertension'] },
  { preset: 'pulmonologist', kind: 'appointment', everyDays: 365, everyMonths: 12, title: { fr: 'Pneumologue', en: 'Lung specialist' }, only: ['asthma'] },
  { preset: 'neurologist', kind: 'appointment', everyDays: 365, everyMonths: 12, title: { fr: 'Neurologue', en: 'Neurologist' }, only: ['migraine', 'epilepsy', 'parkinson', 'alzheimer'] },
  { preset: 'allergist', kind: 'appointment', everyDays: 365, everyMonths: 12, title: { fr: 'Allergologue', en: 'Allergist' }, only: ['allergy'] },
  { preset: 'gastro', kind: 'appointment', everyDays: 365, everyMonths: 12, title: { fr: 'Gastro-entérologue', en: 'Gastroenterologist' }, only: ['digestive'] },
  { preset: 'endo', kind: 'appointment', everyDays: 91, everyMonths: 3, title: { fr: 'Diabétologue', en: 'Endocrinologist' }, only: ['diabetes'] },
  { preset: 'hba1c', kind: 'appointment', everyDays: 91, everyMonths: 3, title: { fr: 'Prise de sang HbA1c', en: 'HbA1c blood test' }, only: ['diabetes'] },
  { preset: 'eyes', kind: 'appointment', everyDays: 365, everyMonths: 12, title: { fr: 'Ophtalmologue (fond d’œil)', en: 'Eye exam' }, only: ['diabetes'] },
  { preset: 'dentist', kind: 'appointment', everyDays: 365, everyMonths: 12, title: { fr: 'Dentiste', en: 'Dentist' } },
  { preset: 'feet', kind: 'appointment', everyDays: 365, everyMonths: 12, title: { fr: 'Podologue', en: 'Podiatrist' }, only: ['diabetes'] },
];

/* ---------- iCalendar (RFC 5545) ---------- */

export function icsEscape(s: string): string {
  return s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}

/** Fold lines longer than 75 octets (UTF-8), continuation lines start with a space. */
export function fold(line: string): string {
  const enc = new TextEncoder();
  const out: string[] = [];
  let cur = '';
  let bytes = 0;
  for (const ch of line) {
    const n = enc.encode(ch).length;
    const limit = out.length === 0 ? 75 : 74; // continuation lines lose one octet to the leading space
    if (bytes + n > limit) {
      out.push(cur);
      cur = '';
      bytes = 0;
    }
    cur += ch;
    bytes += n;
  }
  out.push(cur);
  return out.join('\r\n ');
}

const stampUtc = (ms: number) => new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
const localDate = (ms: number) => dayKey(new Date(ms)).replace(/-/g, '');
const localDateTime = (ms: number) => {
  const d = new Date(ms);
  return `${localDate(ms)}T${pad(d.getHours())}${pad(d.getMinutes())}00`;
};

const BYDAY = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];

function rrule(r: Resolved, start: number, every: number): string {
  const days = weekdaysOf(r);
  if (days.length) return `RRULE:FREQ=WEEKLY;BYDAY=${days.map((d) => BYDAY[d]).join(',')}`;
  const months = monthsOf(r);
  if (months) {
    if (months % 12 === 0) return `RRULE:FREQ=YEARLY;INTERVAL=${months / 12}`;
    const day = keptDay(r, start) ?? new Date(start).getDate();
    // The 31st, where a month has no 31st, is its last day.
    const last = day > 28 ? `;BYMONTHDAY=${Array.from({ length: day - 27 }, (_, i) => 28 + i).join(',')};BYSETPOS=-1` : '';
    return `RRULE:FREQ=MONTHLY;INTERVAL=${months}${last}`;
  }
  if (!every) return '';
  return every % 365 === 0 ? `RRULE:FREQ=YEARLY;INTERVAL=${every / 365}` : `RRULE:FREQ=DAILY;INTERVAL=${every}`;
}

/** What the calendar file carries: something with a day, and not a one-off visit already gone. */
export const exportable = (list: Resolved[]): Resolved[] => list.filter((r) => r.dueAt !== null && !r.missed && !(hasAt(r) && (r.state === 'done' || r.state === 'overdue')));

/** One VEVENT per scheduled reminder. Times are floating (the phone's local time). */
export function toIcs(list: Resolved[], opts: { now?: number; note?: string } = {}): string {
  const now = opts.now ?? Date.now();
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//remeed//reminders//FR', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:remeed'];
  // Past one-off visits are over, and the next of a repeat is proposed in the app, not invented here.
  for (const r of exportable(list)) {
    if (r.dueAt === null) continue;
    if (hasAt(r)) {
      const mins = Math.max(1, Math.round(r.durationMin ?? DEFAULT_DURATION_MIN));
      const detail = [r.practitioner, r.notes, r.link, opts.note].filter(Boolean).join('\n');
      lines.push('BEGIN:VEVENT', `UID:${r.id}@remeed`, `DTSTAMP:${stampUtc(now)}`, `DTSTART:${localDateTime(r.dueAt)}`, `DURATION:PT${mins}M`, `SUMMARY:${icsEscape(r.title)}`);
      if (r.place) lines.push(`LOCATION:${icsEscape(r.place)}`);
      if (detail) lines.push(`DESCRIPTION:${icsEscape(detail)}`);
      for (const trigger of ['-P1D', '-PT2H']) lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${icsEscape(r.title)}`, `TRIGGER:${trigger}`, 'END:VALARM');
      lines.push('END:VEVENT');
      continue;
    }
    const timed = r.kind === 'change' || isRoutine(r);
    const every = cycleDays(r) || (isRoutine(r) ? 1 : 0);
    // A routine already done today starts tomorrow in the calendar too.
    const start = r.state === 'done' && isRoutine(r) ? nextRoutine(r, startOfDay(r.dueAt) + DAY_MS + 1)! : r.dueAt;
    lines.push('BEGIN:VEVENT', `UID:${r.id}@remeed`, `DTSTAMP:${stampUtc(now)}`);
    if (timed) lines.push(`DTSTART:${localDateTime(start)}`, 'DURATION:PT15M');
    else lines.push(`DTSTART;VALUE=DATE:${localDate(start)}`, `DTEND;VALUE=DATE:${localDate(new Date(start).setDate(new Date(start).getDate() + 1))}`);
    // Yearly cycles stay on the same date across leap years.
    const rule = rrule(r, start, every);
    if (rule) lines.push(rule);
    lines.push(`SUMMARY:${icsEscape(r.title)}`);
    if (opts.note) lines.push(`DESCRIPTION:${icsEscape(opts.note)}`);
    // All-day events ring at 9:00 that day; timed ones at their start.
    lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${icsEscape(r.title)}`, `TRIGGER:${timed ? 'PT0M' : 'PT9H'}`, 'END:VALARM', 'END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.map(fold).join('\r\n') + '\r\n';
}
