// Quiet hours: what can wait, waits. Pure: the choice is the synced record settings/alerts,
// read by the push function. Never held: a reminder at the time someone set, its follow-ups,
// a low to recheck, a timer, an alert about a relative.

import { parseTime } from './reminders';

export type AlertPrefs = { quiet?: { from: string; to: string } };

/** A valid choice from whatever was saved; null when there is none. */
export function cleanAlerts(raw: unknown): AlertPrefs | null {
  const r = raw as AlertPrefs | null;
  if (!r || typeof r !== 'object') return null;
  const q = r.quiet;
  if (!q || typeof q !== 'object' || !parseTime(q.from) || !parseTime(q.to) || q.from === q.to) return {};
  return { quiet: { from: q.from, to: q.to } };
}

export type Quiet = { on: boolean; /** The current quiet stretch, or the last one. */ start: number; end: number };

const DAY = 86_400_000;

/** Where `now` (wall clock) stands; null without quiet hours. */
export function quietAt(prefs: AlertPrefs | null | undefined, now: number): Quiet | null {
  const from = parseTime(prefs?.quiet?.from);
  const to = parseTime(prefs?.quiet?.to);
  if (!from || !to) return null;
  const on = (day: number, [h, m]: [number, number]) => new Date(day).setHours(h, m, 0, 0);
  const crosses = from[0] * 60 + from[1] > to[0] * 60 + to[1];
  // Tonight's stretch, then the one before.
  for (const back of [0, 1, 2]) {
    const day = new Date(now - back * DAY).setHours(12, 0, 0, 0);
    const start = on(day, from);
    if (start > now) continue;
    const end = on(crosses ? day + DAY : day, to);
    return { on: now < end, start, end };
  }
  return null;
}
