// The day's two pushes: in the evening "Clôturer la journée ?" (at the time the
// person picked, only when the day isn't closed and something happened or was
// planned), and on Sunday at 18:00 "Votre semaine", which opens /week. Pure:
// the push function (supabase/functions/push) runs it every minute, in UTC,
// after moving "now" to the phone's wall clock, as pushPlan.ts does.

import { type Days, isClosed } from './days';
import { dayKey, type Entry } from './diabetes';
import { offsetMs, type Push } from './pushPlan';
import { type AlertPrefs, quietAt } from './quiet';
import { hasAt, isRoutine, nextRoutine, parseTime, type Reminder, startOfDay } from './reminders';

/** The choice, synced as settings/day-push. Absent: both on, the evening one at 21:00. */
export type DayPush = { evening: boolean; time: string; weekly: boolean };
export const DEFAULT_DAY_PUSH: DayPush = { evening: true, time: '21:00', weekly: true };
/** The weekly push: Sunday at this hour. */
export const WEEK_HOUR = 18;
/** A push missed by more than this (a late run, quiet hours) is dropped. */
const WINDOW_MS = 3 * 3_600_000;

/** A valid choice from whatever was saved; null when there is none. */
export function cleanDayPush(raw: unknown): DayPush | null {
  const r = raw as Partial<DayPush> | null;
  if (!r || typeof r !== 'object') return null;
  const time = parseTime(r.time) ? r.time! : DEFAULT_DAY_PUSH.time;
  return { evening: r.evening !== false, time, weekly: r.weekly !== false };
}

export type DayPushInput = {
  now: number;
  tz: string;
  lang: 'fr' | 'en';
  prefs: DayPush | null;
  days: Days | null;
  reminders: Reminder[];
  entries: Entry[];
  alerts?: AlertPrefs | null;
};

const TEXT = {
  fr: { close: 'Clôturer la journée ?', closeBody: "Un coup d'œil à ce qui a été fait aujourd'hui.", week: 'Votre semaine', weekBody: 'Les 7 derniers jours, en un coup d’œil.' },
  en: { close: 'Close the day?', closeBody: 'A look at what was done today.', week: 'Your week', weekBody: 'The last 7 days at a glance.' },
};

/** Something was planned or logged that day (wall clock): a routine due, a timed reminder, a log entry. */
function hasSomething(reminders: Reminder[], entries: Entry[], now: number, shift: (t: number) => number): boolean {
  const today = startOfDay(now);
  const day = dayKey(new Date(now));
  if (entries.some((e) => dayKey(new Date(shift(Date.parse(e.at)))) === day)) return true;
  return reminders.some((r) => {
    if (!r.enabled) return false;
    if (isRoutine(r)) {
      const at = nextRoutine(r, now);
      return at !== null && startOfDay(at) === today;
    }
    if (hasAt(r)) return startOfDay(shift(Date.parse(r.at!))) === today;
    return r.nextDue === day;
  });
}

/** The pushes due now. Their keys name the day, so each is sent once (push_log). */
export function planDayPushes(input: DayPushInput): Push[] {
  const prefs = input.prefs ?? DEFAULT_DAY_PUSH;
  const shift = (t: number) => t + offsetMs(input.tz, t);
  // From here on, Date's UTC fields read the phone's wall clock (the function runs in UTC).
  const now = shift(input.now);
  const day = dayKey(new Date(now));
  const tx = TEXT[input.lang] ?? TEXT.fr;
  if (quietAt(input.alerts, now)?.on) return [];
  const out: Push[] = [];

  const time = parseTime(prefs.time);
  if (prefs.evening && time) {
    const at = new Date(startOfDay(now)).setHours(time[0], time[1], 0, 0);
    // Until midnight at the latest: past it, there is another day to close.
    if (now >= at && now - at < WINDOW_MS && !isClosed(input.days, day) && hasSomething(input.reminders, input.entries, now, shift)) {
      out.push({ key: `day:close:${day}`, title: tx.close, body: tx.closeBody, url: '/' });
    }
  }

  const d = new Date(now);
  if (prefs.weekly && d.getDay() === 0) {
    const at = new Date(startOfDay(now)).setHours(WEEK_HOUR, 0, 0, 0);
    if (now >= at && now - at < WINDOW_MS) out.push({ key: `day:week:${day}`, title: tx.week, body: tx.weekBody, url: '/week' });
  }
  return out;
}
