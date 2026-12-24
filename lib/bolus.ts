// Bolus calculator: pure maths on the owner's own parameters. Opt-in, a suggestion only:
// nothing here logs a dose. Glucose, target and ISF are in mg/dL (see lib/diabetes.ts).
import { classify, type Entry, isPlausible, type Settings } from './diabetes';
import { recentLow } from './medSafety';

export const BLOCKS = ['morning', 'noon', 'evening', 'night'] as const;
export type Block = (typeof BLOCKS)[number];

export type BolusSettings = {
  enabled: boolean;
  acknowledged: boolean;
  /** Grams of carbs covered by 1 U. */
  icr?: number;
  /** Optional ICR per time of day; a missing block uses `icr`. */
  blockIcr: Partial<Record<Block, number>>;
  /** First hour (0–23) of each block, increasing; night wraps past midnight. */
  blockStarts: Record<Block, number>;
  /** mg/dL lowered by 1 U. */
  isf?: number;
  target?: number;
  /** How long a rapid dose stays active. */
  actionHours: number;
  step: 0.5 | 1;
  maxBolus: number;
  /** When the parameters were last saved (ISO). */
  updatedAt?: string;
};

export const DEFAULT_BOLUS: BolusSettings = {
  enabled: false,
  acknowledged: false,
  blockIcr: {},
  blockStarts: { morning: 5, noon: 11, evening: 17, night: 22 },
  actionHours: 4,
  step: 0.5,
  maxBolus: 15,
};

export const STALE_DAYS = 180;

const inRange = (v: number | undefined, min: number, max: number) => v !== undefined && v >= min && v <= max;

/** Bounds that catch typos in the parameters. */
export const PARAM_CHECKS = {
  icr: (v?: number) => inRange(v, 1, 150),
  isf: (v?: number) => inRange(v, 5, 600),
  target: (v?: number) => inRange(v, 70, 250),
  actionHours: (v?: number) => inRange(v, 2, 8),
  maxBolus: (v?: number) => inRange(v, 1, 100),
};

export function validStarts(starts: Record<Block, number>): boolean {
  return BLOCKS.every((b, i) => {
    const h = starts[b];
    return Number.isInteger(h) && h >= 0 && h <= 23 && (i === 0 || starts[BLOCKS[i - 1]] < h);
  });
}

export function isComplete(s: BolusSettings): boolean {
  return (
    (Object.keys(PARAM_CHECKS) as (keyof typeof PARAM_CHECKS)[]).every((k) => PARAM_CHECKS[k](s[k])) &&
    Object.values(s.blockIcr).every((v) => v === undefined || PARAM_CHECKS.icr(v)) &&
    validStarts(s.blockStarts) &&
    (s.step === 0.5 || s.step === 1)
  );
}

export function blockAt(date: Date, starts: Record<Block, number>): Block {
  const h = date.getHours();
  return [...BLOCKS].reverse().find((b) => h >= starts[b]) ?? 'night';
}

/** Insulin still active from logged rapid doses, with a linear decay over `actionHours`. */
export function insulinOnBoard(entries: Entry[], actionHours: number, now: Date): number {
  const span = actionHours * 3600_000;
  if (!(span > 0)) return 0;
  return entries.reduce((total, e) => {
    if (e.kind !== 'insulin' || e.insulin === 'basal') return total;
    // The pump's own corrections are summed per hour and stamped at its start: count them
    // from its end (or now), so active insulin is never underestimated.
    const given = e.auto ? Math.min(Date.parse(e.at) + 3600_000, now.getTime()) : Date.parse(e.at);
    const age = now.getTime() - given;
    // A dose stamped a few minutes ahead (the form allows 5) counts in full.
    if (!(age < span && age >= -5 * 60_000)) return total;
    return total + e.value * (1 - Math.max(0, age) / span);
  }, 0);
}

export type Warning = 'missingParams' | 'invalid' | 'hypo' | 'recentHypo' | 'noGlucose' | 'capped' | 'stale';

export type BolusResult = {
  /** carbs / ICR */
  meal: number;
  /** (glucose − target) / ISF, negative below target. */
  correction: number;
  /** Active insulin from earlier rapid doses. */
  iob: number;
  /** The part of `iob` actually deducted: it only reduces a positive correction. */
  iobUsed: number;
  total: number;
  /** `total` rounded down to the pen step. */
  rounded: number;
  icr?: number;
  block: Block;
  /** What was calculated before the maximum bolus cut it. */
  uncapped?: number;
  /** The reading that stops any suggestion. */
  low?: Entry;
  warnings: Warning[];
};

export function computeBolus(input: {
  carbs?: number; // g
  glucose?: number; // mg/dL
  entries: Entry[];
  bolus: BolusSettings;
  diabetes: Settings;
  now: Date;
}): BolusResult {
  const { carbs, glucose, entries, bolus, diabetes, now } = input;
  const block = blockAt(now, bolus.blockStarts);
  const none = { meal: 0, correction: 0, iob: 0, iobUsed: 0, total: 0, rounded: 0, block };

  // Checked first: a hypo must be flagged even when nothing else can be computed.
  if (glucose !== undefined && isPlausible('glucose', glucose)) {
    const range = classify(glucose, diabetes);
    if (range === 'low' || range === 'veryLow') return { ...none, warnings: ['hypo'] };
  }
  const low = recentLow(entries, diabetes, now);
  if (low) return { ...none, low, warnings: ['recentHypo'] };
  if (!isComplete(bolus)) return { ...none, warnings: ['missingParams'] };
  if (
    (glucose !== undefined && !isPlausible('glucose', glucose)) ||
    (carbs !== undefined && carbs !== 0 && !isPlausible('carbs', carbs))
  )
    return { ...none, warnings: ['invalid'] };

  const warnings: Warning[] = [];
  const icr = bolus.blockIcr[block] ?? bolus.icr!;
  const meal = (carbs ?? 0) / icr;
  const correction = glucose === undefined ? 0 : (glucose - bolus.target!) / bolus.isf!;
  if (glucose === undefined) warnings.push('noGlucose');
  const iob = insulinOnBoard(entries, bolus.actionHours, now);
  const iobUsed = Math.min(iob, Math.max(0, correction));

  let total = Math.max(0, meal + correction - iobUsed);
  let uncapped: number | undefined;
  if (total > bolus.maxBolus) {
    uncapped = total;
    total = bolus.maxBolus;
    warnings.push('capped');
  }
  if (!bolus.updatedAt || now.getTime() - Date.parse(bolus.updatedAt) > STALE_DAYS * 86_400_000) warnings.push('stale');

  // The epsilon keeps 2.9999999 (float noise for 3) from dropping a whole step.
  const rounded = Math.floor(total / bolus.step + 1e-9) * bolus.step;
  return { meal, correction, iob, iobUsed, total, rounded, icr, block, uncapped, warnings };
}
