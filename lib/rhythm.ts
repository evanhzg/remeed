// A kind rhythm: "5 jours sur 7". Counts over a window of days, never a
// chain: a day without counts nothing, and nothing is ever lost. Pure.

import type { Days } from './days';

export type Rhythm = { /** Days that count. */ days: number; /** Days it applied to. */ of: number };

const pad = (n: number) => String(n).padStart(2, '0');
const keyOf = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** The `n` days ending `endBack` days before today, oldest first. Counted on the calendar: a clock change loses none. */
export function windowDays(n: number, now: number, endBack = 0): string[] {
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(now);
    d.setHours(12, 0, 0, 0);
    d.setDate(d.getDate() - endBack - (n - 1 - i));
    return keyOf(d);
  });
}

/** How many of `days` pass `test`; a day where it returns null doesn't apply (no dose planned, say). */
export function countDays(days: string[], test: (day: string) => boolean | null): Rhythm {
  let hit = 0;
  let of = 0;
  for (const d of days) {
    const r = test(d);
    if (r === null) continue;
    of++;
    if (r) hit++;
  }
  return { days: hit, of };
}

/** Days closed among `days`. */
export const closedRhythm = (rec: Days | null | undefined, days: string[]): Rhythm => {
  const closed = new Set(rec?.closed ?? []);
  return countDays(days, (d) => closed.has(d));
};

/** Days where every dose was noted on time, among the days with doses counted. */
export const onTimeRhythm = (rec: Days | null | undefined, days: string[]): Rhythm =>
  countDays(days, (d) => {
    const x = rec?.doses?.[d];
    return x && x.planned > 0 ? x.onTime >= x.planned : null;
  });
