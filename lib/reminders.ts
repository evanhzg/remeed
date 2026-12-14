// Reminders without a server: pure scheduling + an .ics export so the phone's
// own calendar sends the notifications. No I/O here, fully unit-tested.

import { dayKey, type Entry } from './diabetes';
import { DAY_MS, type Item } from './predict';

export type ReminderKind = 'basal' | 'check' | 'change' | 'appointment' | 'custom';

export type Reminder = {
  id: string;
  kind: ReminderKind;
  title: string;
  /** Routine reminders ring at this local time, 'HH:mm'. */
  time?: string;
  /** Repeat every N days (routines default to 1; dated reminders without it are one-off). */
  everyDays?: number;
  /** Next due day (dated reminders, YYYY-MM-DD) or first day of a routine. */
  nextDue?: string;
  /** Linked stock item for kind 'change'. */
  itemId?: string;
  enabled: boolean;
  /** Last time it was marked done (ISO). */
  lastDone?: string;
  /** Which suggestion it came from, so it isn't offered twice. */
  preset?: string;
};

export type State = 'overdue' | 'today' | 'soon' | 'later' | 'done' | 'unscheduled';

export type Resolved = Reminder & {
  state: State;
  /** Next (or current) occurrence, epoch ms; null when nothing to schedule yet. */
  dueAt: number | null;
  /** Whole days from today to dueAt (0 = today, negative = late). */
  days: number | null;
};

export type Context = { now?: number; items?: Item[]; entries?: Entry[] };

/* ---------- Dates ---------- */

const pad = (n: number) => String(n).padStart(2, '0');

export function parseTime(time?: string): [number, number] | null {
  const m = /^(\d{1,2})[:h](\d{2})$/.exec((time ?? '').trim());
  if (!m || +m[1] > 23 || +m[2] > 59) return null;
  return [+m[1], +m[2]];
}

export const isRoutine = (r: Pick<Reminder, 'time' | 'kind'>) => r.kind !== 'change' && parseTime(r.time) !== null;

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
  const every = Math.max(1, Math.round(r.everyDays ?? 1));
  const anchor = r.nextDue ? startOfDay(r.nextDue) : startOfDay(from);
  const today = startOfDay(from);
  if (anchor >= today) return at(anchor, time);
  const k = Math.ceil(dayDiff(anchor, today) / every);
  const d = new Date(anchor);
  d.setDate(d.getDate() + k * every);
  return at(d.getTime(), time);
}

function autoDone(r: Reminder, occurrence: number, entries: Entry[]): boolean {
  if (r.kind === 'basal') {
    const day = dayKey(new Date(occurrence));
    return entries.some((e) => e.kind === 'insulin' && e.insulin === 'basal' && dayKey(e.at) === day);
  }
  if (r.kind === 'check') {
    const from = occurrence - 60 * 60_000;
    const day = dayKey(new Date(occurrence));
    return entries.some((e) => e.kind === 'glucose' && Date.parse(e.at) >= from && dayKey(e.at) === day);
  }
  return false;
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
  let r2 = r;

  if (r.kind === 'change') {
    const item = ctx.items?.find((i) => i.id === r.itemId);
    dueAt = changeDue(item);
    r2 = { ...r, everyDays: item?.changeEveryDays, title: r.title || item?.name || '' };
  } else if (isRoutine(r)) {
    dueAt = nextRoutine(r, now);
    if (dueAt !== null && startOfDay(dueAt) === today) {
      const done = (r.lastDone && startOfDay(Date.parse(r.lastDone)) === today) || autoDone(r, dueAt, ctx.entries ?? []);
      if (done) return { ...r2, state: 'done', dueAt, days: 0 };
      return { ...r2, state: now >= dueAt ? 'overdue' : 'today', dueAt, days: 0 };
    }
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

export function resolveAll(list: Reminder[], ctx: Context = {}): Resolved[] {
  return list
    .filter((r) => r.enabled)
    .map((r) => resolve(r, ctx))
    .sort((a, b) => RANK[a.state] - RANK[b.state] || (a.dueAt ?? Infinity) - (b.dueAt ?? Infinity));
}

/** What the Today card shows: late, due today, and changes due tomorrow (to prepare). */
export const needsAttention = (r: Resolved) =>
  r.state === 'overdue' || r.state === 'today' || (r.state === 'soon' && r.kind === 'change');

/** Patch for "done" on a dated reminder: next = done day + cycle, or off if one-off. */
export function doneOn(r: Reminder, when: number): Partial<Reminder> {
  const lastDone = new Date(when).toISOString();
  if (isRoutine(r)) return { lastDone };
  if (r.everyDays && r.everyDays > 0) return { lastDone, nextDue: addDays(when, Math.round(r.everyDays)) };
  return { lastDone, enabled: false };
}

/* ---------- Suggestions ---------- */

export type Preset = Omit<Reminder, 'id' | 'enabled' | 'title'> & { preset: string; title: { fr: string; en: string } };

export const PRESETS: Preset[] = [
  { preset: 'basal', kind: 'basal', time: '21:00', everyDays: 1, title: { fr: 'Insuline lente', en: 'Basal insulin' } },
  { preset: 'check-morning', kind: 'check', time: '08:00', everyDays: 1, title: { fr: 'Glycémie du matin', en: 'Morning glucose' } },
  { preset: 'check-bedtime', kind: 'check', time: '22:30', everyDays: 1, title: { fr: 'Glycémie du coucher', en: 'Bedtime glucose' } },
  { preset: 'endo', kind: 'appointment', everyDays: 91, title: { fr: 'Diabétologue', en: 'Endocrinologist' } },
  { preset: 'hba1c', kind: 'appointment', everyDays: 91, title: { fr: 'Prise de sang HbA1c', en: 'HbA1c blood test' } },
  { preset: 'eyes', kind: 'appointment', everyDays: 365, title: { fr: 'Ophtalmologue (fond d’œil)', en: 'Eye exam' } },
  { preset: 'dentist', kind: 'appointment', everyDays: 365, title: { fr: 'Dentiste', en: 'Dentist' } },
  { preset: 'feet', kind: 'appointment', everyDays: 365, title: { fr: 'Podologue', en: 'Podiatrist' } },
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

/** One VEVENT per scheduled reminder. Times are floating (the phone's local time). */
export function toIcs(list: Resolved[], opts: { now?: number; note?: string } = {}): string {
  const now = opts.now ?? Date.now();
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//remeed//reminders//FR', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:remeed'];
  for (const r of list) {
    if (r.dueAt === null) continue;
    const timed = r.kind === 'change' || isRoutine(r);
    const every = r.everyDays && r.everyDays > 0 ? Math.round(r.everyDays) : isRoutine(r) ? 1 : 0;
    // A routine already done today starts tomorrow in the calendar too.
    const start = r.state === 'done' && isRoutine(r) ? nextRoutine(r, startOfDay(r.dueAt) + DAY_MS + 1)! : r.dueAt;
    lines.push('BEGIN:VEVENT', `UID:${r.id}@remeed`, `DTSTAMP:${stampUtc(now)}`);
    if (timed) lines.push(`DTSTART:${localDateTime(start)}`, 'DURATION:PT15M');
    else lines.push(`DTSTART;VALUE=DATE:${localDate(start)}`, `DTEND;VALUE=DATE:${localDate(new Date(start).setDate(new Date(start).getDate() + 1))}`);
    // Yearly cycles stay on the same date across leap years.
    if (every) lines.push(every % 365 === 0 ? `RRULE:FREQ=YEARLY;INTERVAL=${every / 365}` : `RRULE:FREQ=DAILY;INTERVAL=${every}`);
    lines.push(`SUMMARY:${icsEscape(r.title)}`);
    if (opts.note) lines.push(`DESCRIPTION:${icsEscape(opts.note)}`);
    // All-day events ring at 9:00 that day; timed ones at their start.
    lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${icsEscape(r.title)}`, `TRIGGER:${timed ? 'PT0M' : 'PT9H'}`, 'END:VALARM', 'END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.map(fold).join('\r\n') + '\r\n';
}
