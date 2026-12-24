// The safety limits around insulin and glucose, in one place for review. Pure.
// Glucose in mg/dL, insulin in units. See lib/safetyText.ts for what is said.

import { classify, type Entry, isPlausible, type Range, type Settings } from './diabetes';
import type { BolusSettings } from './bolus';

/** No dose is suggested for this long after a low reading, even if a later one is higher. */
export const RECENT_LOW_MS = 60 * 60_000;
/** A rapid dose above this asks to be confirmed when no maximum bolus was ever set. */
export const CONFIRM_ABOVE_U = 25;
/** Under this, a low is severe whatever the person's own thresholds say. */
export const SEVERE_LOW = 54;

/** Low by the person's own limit, or under SEVERE_LOW whatever that limit says. */
export function isLow(mgdl: number, s: Settings): boolean {
  const range = classify(mgdl, { ...s, low: Math.max(s.low, SEVERE_LOW) });
  return range === 'low' || range === 'veryLow';
}

/** The newest low reading (typed, pump or sensor) of the last hour. */
export function recentLow(entries: Entry[], s: Settings, now: Date): Entry | undefined {
  let found: Entry | undefined;
  for (const e of entries) {
    if (e.kind !== 'glucose' || !isPlausible('glucose', e.value)) continue;
    const age = now.getTime() - Date.parse(e.at);
    // The form allows a time a few minutes ahead.
    if (!(age < RECENT_LOW_MS && age >= -5 * 60_000)) continue;
    if (isLow(e.value, s) && (!found || e.at > found.at)) found = e;
  }
  return found;
}

/** The dose above which a rapid insulin entry is confirmed: the person's maximum bolus once saved. */
export const doseLimit = (b: Pick<BolusSettings, 'maxBolus' | 'updatedAt'>) => (b.updatedAt && b.maxBolus > 0 ? b.maxBolus : CONFIRM_ABOVE_U);

/** The rapid dose among what is about to be saved that needs a confirmation, if any. */
export function doseToConfirm(list: readonly { kind: string; value: number; insulin?: string }[], b: Pick<BolusSettings, 'maxBolus' | 'updatedAt'>): number | undefined {
  return list.find((d) => d.kind === 'insulin' && d.insulin !== 'basal' && d.value > doseLimit(b))?.value;
}

export type Escalation = 'veryLow' | 'veryHigh';

/** Whether a reading calls for more than the usual advice. */
export function escalation(mgdl: number, s: Settings): Escalation | undefined {
  const range: Range = classify(mgdl, s);
  if (range === 'veryLow' || classify(mgdl, { ...s, veryLow: SEVERE_LOW }) === 'veryLow') return 'veryLow';
  return range === 'veryHigh' ? 'veryHigh' : undefined;
}
