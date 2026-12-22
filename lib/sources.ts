// Where the data comes from: what was typed in, what came from the pump or a sensor, and
// how fresh each source is. Pure, no I/O, unit-tested; shown by app/sources.tsx.

import type { Check } from './care';
import { isSensorId } from './cgm';
import type { Entry } from './diabetes';

/** A sensor without a new reading for this long is said to be late. */
export const LATE_MIN = 30;

export type Counts = { glucoseTyped: number; glucoseSensor: number; carbs: number; insulinTyped: number; insulinPump: number; checks: number; lastTyped?: number; lastCheck?: number };

/** How many of each, and when something was last typed in. */
export function countSources(entries: Entry[], checks: Check[]): Counts {
  const out: Counts = { glucoseTyped: 0, glucoseSensor: 0, carbs: 0, insulinTyped: 0, insulinPump: 0, checks: checks.length };
  for (const e of entries) {
    const t = Date.parse(e.at);
    const typed = !isSensorId(e.id) && e.source !== 'pump';
    if (e.kind === 'glucose') typed ? out.glucoseTyped++ : out.glucoseSensor++;
    else if (e.kind === 'carbs') out.carbs++;
    else if (e.kind === 'insulin') typed ? out.insulinTyped++ : out.insulinPump++;
    if (typed && Number.isFinite(t)) out.lastTyped = Math.max(out.lastTyped ?? 0, t);
  }
  for (const c of checks) {
    const t = Date.parse(c.at);
    if (Number.isFinite(t)) out.lastCheck = Math.max(out.lastCheck ?? 0, t);
  }
  return out;
}

/** Minutes since an ISO time, or null without one. */
export const minutesSince = (iso: string | undefined, now: number) => {
  const t = iso ? Date.parse(iso) : NaN;
  return Number.isFinite(t) ? Math.max(0, Math.floor((now - t) / 60_000)) : null;
};
