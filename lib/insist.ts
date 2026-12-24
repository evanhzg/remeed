// Reminders that can't be missed: follow-ups until it is done, "later", "not this time",
// and an alert to a relative. Pure and unit-tested; the push function runs it on the phone's
// wall clock (see pushPlan.ts), the app on local time.

import type { Entry } from './diabetes';
import { dayKey } from './diabetes';
import { CHECK_IN, coveredBy, isOnce, isRoutine, nextRoutine, previousRing, type Reminder, ringDone, ringSkipped, startOfDay } from './reminders';

const MIN = 60_000;
const HOUR = 60 * MIN;

/** Minutes after the ring (or after "later") at which it rings again while not done. */
export const FOLLOW_UPS = [15, 30, 60] as const;
/** A relative is told this long after the ring while it goes unanswered, unless the reminder says otherwise. */
export const ALERT_AFTER = 90;
export const ALERT_CHOICES = [30, 60, 90, 120] as const;
/** The reminder's own delay; anything unknown is the usual one. */
export const alertAfter = (r: Pick<Reminder, 'alertAfter'>): number => ((ALERT_CHOICES as readonly unknown[]).includes(r.alertAfter) ? r.alertAfter! : ALERT_AFTER);
/** "Later", in minutes. */
export const LATER = [10, 30, 60] as const;
/** A ring, or the alert, missed by more than this is dropped. */
const LATE = 3 * HOUR;
const ALERT_LATE = 4 * HOUR;
/** Relatives who were told hear that it is done up to this long after the ring. */
const DONE_LATE = 12 * HOUR;

/** A set time and something to do: only these can insist. The check-in is a personal affair and never reaches anyone. */
export const canInsist = (r: Pick<Reminder, 'time' | 'kind' | 'at'>) => isRoutine(r) || isOnce(r);
export const canAlert = (r: Pick<Reminder, 'time' | 'kind' | 'at' | 'preset'>) => canInsist(r) && r.preset !== CHECK_IN;
/** What must be shared with a relative for them to be told of this reminder. */
export const scopeOf = (r: Pick<Reminder, 'kind'>): 'diabetes' | 'reminders' => (r.kind === 'basal' || r.kind === 'check' ? 'diabetes' : 'reminders');

export type Occurrence = { at: number; day: string };

/**
 * The ring with no answer, however old: today's once its time has come, else the one before. It is
 * what the app lets you answer for as long as it shows late. Null when done or skipped.
 */
export function openRing(r: Reminder, now: number, entries: Entry[] = []): Occurrence | null {
  if (!r.enabled || !canInsist(r)) return null;
  if (isOnce(r)) {
    const at = Date.parse(r.at!);
    const day = dayKey(new Date(at));
    if (at > now || (r.lastDone && Date.parse(r.lastDone) >= at - 3_600_000) || skipped(r, day)) return null;
    return { at, day };
  }
  const today = nextRoutine(r, startOfDay(now));
  const isToday = today !== null && startOfDay(today) === startOfDay(now) && today <= now;
  const at = isToday ? today : previousRing(r, now);
  if (at === null || (!isToday && r.since && at < Date.parse(r.since))) return null;
  const day = dayKey(new Date(at));
  if (ringDone(r, day, at, true) || skipped(r, day) || coveredBy(r, at, entries)) return null;
  return { at, day };
}

/** The ring still ringing: an open one, until a while after it (or after "later"). Older ones stay quiet. */
export function waiting(r: Reminder, now: number, entries: Entry[] = []): Occurrence | null {
  const o = openRing(r, now, entries);
  return o && now - Math.max(o.at, laterUntil(r, o.day) ?? 0) <= ALERT_LATE ? o : null;
}

export const skipped = ringSkipped;

/** "Later" chosen for that day's ring: when it rings again. */
export function laterUntil(r: Pick<Reminder, 'later'>, day: string): number | null {
  const t = r.later?.day === day && r.later.until ? Date.parse(r.later.until) : NaN;
  return Number.isNaN(t) ? null : t;
}

export const ringLater = (o: Occurrence, minutes: number, now: number): Partial<Reminder> => ({ later: { day: o.day, until: new Date(now + minutes * MIN).toISOString() } });
export const notThisTime = (o: Occurrence): Partial<Reminder> => ({ later: { day: o.day } });

/** What rings now: `key` names this very ring, so each is sent once. Null while nothing is due. */
export function ringing(r: Reminder, o: Occurrence, now: number): { key: string; again: boolean } | null {
  const until = laterUntil(r, o.day);
  const from = until ?? o.at;
  const late = now - from;
  if (late < 0 || late > LATE) return null;
  const step = r.insist ? FOLLOW_UPS.filter((m) => late >= m * MIN).length : 0;
  // Yesterday's plain reminders stay quiet after midnight, as they always have.
  if (!r.insist && until === null && startOfDay(now) !== startOfDay(o.at)) return null;
  return { key: `${r.id}:${o.day}${until === null ? '' : `:l${until}`}${step ? `:${step}` : ''}`, again: step > 0 || until !== null };
}

/** Time to tell the chosen relatives: the follow-ups have had no answer. */
export function alerting(r: Reminder, o: Occurrence, now: number): boolean {
  if (!r.insist || !r.alert?.length || !canAlert(r)) return false;
  const late = now - Math.max(o.at, laterUntil(r, o.day) ?? 0);
  return late >= alertAfter(r) * MIN && late <= ALERT_LATE;
}

/** When the chosen relatives are told, if nothing is answered; null when nobody is. */
export function alertAt(r: Reminder, o: Occurrence): number | null {
  if (!r.insist || !r.alert?.length || !canAlert(r)) return null;
  return Math.max(o.at, laterUntil(r, o.day) ?? 0) + alertAfter(r) * MIN;
}

/** The recent ring that was really marked done (or logged). "Not this time" isn't: that stays the person's own. */
export function answered(r: Reminder, now: number, entries: Entry[] = []): Occurrence | null {
  const last = r.lastDone ? Date.parse(r.lastDone) : NaN;
  if (isOnce(r)) {
    // A one-off may be switched off once done.
    const at = Date.parse(r.at!);
    const day = dayKey(new Date(at));
    return at <= now && now - at <= DONE_LATE && last >= at - HOUR && !skipped(r, day) ? { at, day } : null;
  }
  if (!r.enabled || !isRoutine(r)) return null;
  const today = startOfDay(now);
  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);
  for (const from of [today, yesterday.getTime()]) {
    const at = nextRoutine(r, from);
    if (at === null || startOfDay(at) !== from || at > now) continue;
    const day = dayKey(new Date(at));
    const done = ringDone(r, day, at, true) || coveredBy(r, at, entries);
    return done && !skipped(r, day) && now - at <= DONE_LATE ? { at, day } : null;
  }
  return null;
}
