// Reminders that learn: when a daily reminder is steadily done at another time than
// the one set ("you often take it around 9:20"), offer to move it. Pure and unit-tested.
// It only ever describes what happened and offers to move the reminder's clock time:
// never a dose, never a treatment, never a judgement.

import type { Entry } from './diabetes';
import { CHECK_IN, isRoutine, parseTime, type Reminder } from './reminders';

/** How many recent occurrences make a habit, and what "steady" means. */
export const LEARN = {
  /** At least this many recent days with a completion. */
  MIN: 7,
  /** Only the last days count ("recent"), and of them, the last KEEP occurrences. */
  WINDOW_DAYS: 21,
  KEEP: 14,
  /** Most completions within this many minutes of their median… */
  NEAR_MIN: 20,
  /** …and that median at least this far from the time set. */
  SHIFT_MIN: 15,
  /** "Most": at least two in three. */
  SHARE: 2 / 3,
  /** The suggested time is rounded to this step: "vers 9:20", never "vers 9:17". */
  ROUND_MIN: 5,
} as const;

const DAY_MIN = 1440;
const pad = (n: number) => String(n).padStart(2, '0');

/* ---------- Wall clock ---------- */

/** A moment on the wall clock: the calendar day as a day number, and the minute of that day. */
export type Wall = { day: number; minute: number };

const dayNumber = (y: number, m: number, d: number) => Math.round(Date.UTC(y, m - 1, d) / 86_400_000);

/**
 * Where `ms` falls on the wall clock: the device's own (default), or an IANA time zone.
 * Calendar arithmetic, never 24 h steps, so a DST night is a day like the others.
 */
export function wallOf(ms: number, tz?: string): Wall {
  if (!tz) {
    const d = new Date(ms);
    return { day: dayNumber(d.getFullYear(), d.getMonth() + 1, d.getDate()), minute: d.getHours() * 60 + d.getMinutes() };
  }
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' }).formatToParts(new Date(ms));
  const n = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  return { day: dayNumber(n('year'), n('month'), n('day')), minute: n('hour') * 60 + n('minute') };
}

export const clockOf = (minute: number) => {
  const m = ((Math.round(minute) % DAY_MIN) + DAY_MIN) % DAY_MIN;
  return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
};

/** Minutes between two clock times, the short way round the dial (23:50 and 00:10 are 20 apart). */
export function clockGap(a: string, b: string): number | null {
  const x = parseTime(a);
  const y = parseTime(b);
  if (!x || !y) return null;
  const d = Math.abs(x[0] * 60 + x[1] - (y[0] * 60 + y[1])) % DAY_MIN;
  return Math.min(d, DAY_MIN - d);
}

/* ---------- Which reminders, and their completions ---------- */

/**
 * Only a daily reminder with a set time can learn. Not a glucose check (many readings a day
 * say nothing of a habit), not the evening check-in (it has its own card), nothing dated.
 */
export function learnable(r: Pick<Reminder, 'enabled' | 'kind' | 'time' | 'at' | 'everyDays' | 'preset'>): boolean {
  return r.enabled && isRoutine(r) && Math.max(1, Math.round(r.everyDays ?? 1)) === 1 && r.kind !== 'check' && r.preset !== CHECK_IN;
}

/** The completions kept on a reminder: enough for a habit, no more. */
export function logDone(log: readonly string[] | undefined, at: number): string[] {
  const all = [...(log ?? []).filter((s) => !Number.isNaN(Date.parse(s))), new Date(at).toISOString()];
  return [...new Set(all)].sort((a, b) => Date.parse(a) - Date.parse(b)).slice(-LEARN.KEEP);
}

/** "Not yet": the completions since `from` are taken back. Undefined when none is left. */
export function unlogSince(log: readonly string[] | undefined, from: number): string[] | undefined {
  const kept = (log ?? []).filter((s) => Date.parse(s) < from);
  return kept.length ? kept : undefined;
}

type UseMove = { reminderId?: string; reason: string; at: number };

/**
 * When it was really done: its own log, the doses it took out of the stock, and for the
 * long-acting insulin the doses logged by hand (a pump's own entries say nothing of a habit).
 */
export function completions(r: Pick<Reminder, 'id' | 'kind' | 'doneLog'>, ctx: { moves?: readonly UseMove[]; entries?: readonly Entry[] } = {}): number[] {
  const out = (r.doneLog ?? []).map((s) => Date.parse(s));
  for (const m of ctx.moves ?? []) if (m.reason === 'use' && m.reminderId === r.id) out.push(m.at);
  if (r.kind === 'basal') for (const e of ctx.entries ?? []) if (e.kind === 'insulin' && e.insulin === 'basal' && !e.auto) out.push(Date.parse(e.at));
  return out.filter((t) => Number.isFinite(t));
}

/* ---------- The habit ---------- */

export type Habit = {
  /** The time it is usually done, rounded ('HH:mm'). */
  time: string;
  /** How far that is from the time set, in minutes (negative: earlier). */
  shift: number;
  /** Occurrences looked at, and how many were near the usual time. */
  count: number;
  near: number;
};

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
};

/**
 * Each completion, as minutes from the ring it answers: the nearest one on the dial, so a dose of
 * 00:15 answers the 23:30 ring of the day before (+45), and one of 23:50 the 00:10 ring of the next (−20).
 * One per day, the first; only the last days, and the last KEEP of them.
 */
export function offsets(time: string, times: readonly number[], now: number, tz?: string): number[] {
  const t = parseTime(time);
  if (!t) return [];
  const set = t[0] * 60 + t[1];
  const today = wallOf(now, tz).day;
  const byDay = new Map<number, { at: number; off: number }>();
  for (const at of times) {
    if (at > now) continue;
    const w = wallOf(at, tz);
    let off = w.minute - set;
    let day = w.day;
    // Past half a day away, it answers the ring of the next or the previous day.
    if (off > DAY_MIN / 2) {
      off -= DAY_MIN;
      day += 1;
    } else if (off <= -DAY_MIN / 2) {
      off += DAY_MIN;
      day -= 1;
    }
    if (today - day > LEARN.WINDOW_DAYS || day > today) continue;
    const seen = byDay.get(day);
    if (!seen || at < seen.at) byDay.set(day, { at, off });
  }
  return [...byDay.entries()]
    .sort((a, b) => a[0] - b[0])
    .slice(-LEARN.KEEP)
    .map(([, v]) => v.off);
}

/** A steady habit away from the time set, or null. */
export function findHabit(r: Pick<Reminder, 'time'>, times: readonly number[], now: number, tz?: string): Habit | null {
  const t = parseTime(r.time);
  if (!t) return null;
  const offs = offsets(r.time!, times, now, tz);
  if (offs.length < LEARN.MIN) return null;
  const mid = median(offs);
  const close = offs.filter((o) => Math.abs(o - mid) <= LEARN.NEAR_MIN);
  if (close.length < Math.ceil(offs.length * LEARN.SHARE)) return null;
  // The usual time, from the steady ones only: one odd day doesn't pull it.
  const usual = median(close);
  if (Math.abs(usual) < LEARN.SHIFT_MIN) return null;
  const shift = Math.round(usual / LEARN.ROUND_MIN) * LEARN.ROUND_MIN;
  return { time: clockOf(t[0] * 60 + t[1] + shift), shift, count: offs.length, near: close.length };
}

/* ---------- "Non merci", remembered (settings/learn) ---------- */

/** What was declined for a reminder: the time offered, and the reminder's time then. */
export type Declined = { time: string; from: string };
export type LearnPrefs = { declined: Record<string, Declined> };

const MAX_DECLINED = 300;
const isClock = (v: unknown): v is string => typeof v === 'string' && parseTime(v) !== null && v.length <= 5;

/** The synced record, checked: anything odd is dropped. Null when there is nothing usable. */
export function cleanLearn(v: unknown): LearnPrefs | null {
  if (!v || typeof v !== 'object') return null;
  const raw = (v as { declined?: unknown }).declined;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const declined: Record<string, Declined> = {};
  for (const [id, d] of Object.entries(raw as Record<string, unknown>).slice(0, MAX_DECLINED)) {
    if (id.length > 64 || !d || typeof d !== 'object') continue;
    const { time, from } = d as { time?: unknown; from?: unknown };
    if (isClock(time) && isClock(from)) declined[id] = { time, from };
  }
  return { declined };
}

export function decline(prefs: LearnPrefs | null, id: string, habit: Pick<Habit, 'time'>, from: string): LearnPrefs {
  return { declined: { ...prefs?.declined, [id]: { time: habit.time, from } } };
}

/**
 * The offer to show on a reminder, or null. After "Non merci" it comes back only once the
 * habit has moved on (more than NEAR_MIN from what was offered), or the reminder's time was changed.
 */
export function offerFor(
  r: Pick<Reminder, 'id' | 'enabled' | 'kind' | 'time' | 'at' | 'everyDays' | 'preset'>,
  times: readonly number[],
  now: number,
  declined?: Declined,
  tz?: string,
): Habit | null {
  if (!learnable(r)) return null;
  const habit = findHabit(r, times, now, tz);
  if (!habit) return null;
  if (declined && declined.from === r.time && (clockGap(declined.time, habit.time) ?? Infinity) <= LEARN.NEAR_MIN) return null;
  return habit;
}
