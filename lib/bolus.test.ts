import { describe, expect, it } from 'vitest';
import { blockAt, type BolusSettings, computeBolus, DEFAULT_BOLUS, insulinOnBoard, isComplete, validStarts } from './bolus';
import { DEFAULT_SETTINGS, type Entry, fromUnit } from './diabetes';

const now = new Date(2026, 2, 10, 12, 30);
const ago = (min: number) => new Date(now.getTime() - min * 60_000).toISOString();
let n = 0;
const dose = (value: number, minutes: number, insulin: 'rapid' | 'basal' = 'rapid'): Entry => ({
  id: `d${n++}`,
  at: ago(minutes),
  kind: 'insulin',
  insulin,
  value,
});

const bolus: BolusSettings = {
  ...DEFAULT_BOLUS,
  enabled: true,
  acknowledged: true,
  icr: 10,
  isf: 50,
  target: 110,
  updatedAt: ago(60),
};

const run = (o: { carbs?: number; glucose?: number; entries?: Entry[]; bolus?: Partial<BolusSettings>; now?: Date }) =>
  computeBolus({
    carbs: o.carbs,
    glucose: o.glucose,
    entries: o.entries ?? [],
    bolus: { ...bolus, ...o.bolus },
    diabetes: DEFAULT_SETTINGS,
    now: o.now ?? now,
  });

describe('defaults', () => {
  it('is off and incomplete', () => {
    expect(DEFAULT_BOLUS.enabled).toBe(false);
    expect(isComplete(DEFAULT_BOLUS)).toBe(false);
    expect(isComplete(bolus)).toBe(true);
  });
});

describe('meal and correction', () => {
  it('adds carbs / ICR and (glucose − target) / ISF', () => {
    const r = run({ carbs: 60, glucose: 210 });
    expect(r).toMatchObject({ meal: 6, correction: 2, iob: 0, total: 8, rounded: 8, warnings: [] });
  });
  it('applies a negative correction below target', () => {
    expect(run({ carbs: 60, glucose: 85 })).toMatchObject({ correction: -0.5, total: 5.5, rounded: 5.5 });
  });
  it('never goes below zero', () => {
    expect(run({ glucose: 75 })).toMatchObject({ total: 0, rounded: 0 });
    expect(run({ carbs: 2, glucose: 75 }).total).toBe(0);
  });
  it('skips the correction without glucose', () => {
    expect(run({ carbs: 45 })).toMatchObject({ meal: 4.5, correction: 0, rounded: 4.5, warnings: ['noGlucose'] });
  });
  it('accepts mmol/L through the shared conversion', () => {
    const r = run({ glucose: fromUnit(10, 'mmol/L'), bolus: { isf: fromUnit(3, 'mmol/L'), target: fromUnit(6, 'mmol/L') } });
    expect(r.correction).toBeCloseTo(4 / 3, 6);
    expect(r.rounded).toBe(1);
  });
});

describe('hypo', () => {
  it('suggests nothing below the low threshold, even with carbs', () => {
    expect(run({ carbs: 80, glucose: 69 })).toMatchObject({ rounded: 0, total: 0, warnings: ['hypo'] });
    expect(run({ glucose: 40 }).warnings).toEqual(['hypo']);
  });
  it('allows the low threshold itself', () => {
    expect(run({ carbs: 40, glucose: 70 }).warnings).toEqual([]);
  });
  it('is flagged even when parameters are missing', () => {
    expect(run({ glucose: 60, bolus: { icr: undefined } }).warnings).toEqual(['hypo']);
  });
});

describe('insulin on board', () => {
  it('decays linearly over the action time', () => {
    expect(insulinOnBoard([dose(4, 0)], 4, now)).toBe(4);
    expect(insulinOnBoard([dose(4, 60)], 4, now)).toBe(3);
    expect(insulinOnBoard([dose(4, 240)], 4, now)).toBe(0);
    expect(insulinOnBoard([dose(4, 500), dose(2, 120)], 4, now)).toBe(1);
  });
  it('ignores basal, other kinds and doses far in the future', () => {
    const carbs: Entry = { id: 'c', at: ago(5), kind: 'carbs', value: 50 };
    expect(insulinOnBoard([dose(20, 30, 'basal'), carbs, dose(4, -60)], 4, now)).toBe(0);
    expect(insulinOnBoard([dose(4, -2)], 4, now)).toBe(4);
  });
  it('counts a dose with no insulin type as rapid', () => {
    expect(insulinOnBoard([{ id: 'x', at: ago(0), kind: 'insulin', value: 2 }], 4, now)).toBe(2);
  });
  it('is deducted from the correction', () => {
    expect(run({ carbs: 50, glucose: 260, entries: [dose(2, 120)] })).toMatchObject({ correction: 3, iobUsed: 1, total: 7 });
  });
  it('never eats into the meal dose', () => {
    expect(run({ carbs: 50, glucose: 160, entries: [dose(8, 0)] })).toMatchObject({ iob: 8, iobUsed: 1, total: 5 });
    expect(run({ carbs: 50, entries: [dose(8, 0)] })).toMatchObject({ iobUsed: 0, total: 5 });
  });
  it('leaves a negative correction as it is', () => {
    expect(run({ carbs: 50, glucose: 85, entries: [dose(8, 0)] })).toMatchObject({ iobUsed: 0, total: 4.5 });
  });
});

describe('rounding and cap', () => {
  it('rounds down to the step', () => {
    expect(run({ carbs: 39 }).rounded).toBe(3.5);
    expect(run({ carbs: 39, bolus: { step: 1 } }).rounded).toBe(3);
    expect(run({ carbs: 4 }).rounded).toBe(0);
  });
  it('does not lose a step to float noise', () => {
    // 0.7 + 0.2 + 0.1 === 0.9999999999999999
    const r = run({ carbs: 7, glucose: 125, bolus: { icr: 10, isf: 50, step: 1 } });
    expect(r.total).toBeCloseTo(1, 9);
    expect(r.rounded).toBe(1);
  });
  it('caps at the maximum with a warning', () => {
    const r = run({ carbs: 300, glucose: 110 });
    expect(r).toMatchObject({ total: 15, rounded: 15, warnings: ['capped'] });
    expect(run({ carbs: 150, glucose: 110 }).warnings).toEqual([]);
  });
});

describe('time blocks', () => {
  const at = (h: number) => new Date(2026, 2, 10, h);
  it('picks the block by start hour, night wrapping', () => {
    const s = DEFAULT_BOLUS.blockStarts;
    expect([4, 5, 10, 11, 17, 22, 0].map((h) => blockAt(at(h), s))).toEqual([
      'night', 'morning', 'morning', 'noon', 'evening', 'night', 'night',
    ]);
  });
  it('uses the block ICR, else the default', () => {
    const b = { blockIcr: { morning: 6 } };
    expect(run({ carbs: 60, bolus: b, now: at(8) })).toMatchObject({ icr: 6, meal: 10, block: 'morning' });
    expect(run({ carbs: 60, bolus: b, now: at(12) })).toMatchObject({ icr: 10, meal: 6 });
  });
  it('validates start hours', () => {
    expect(validStarts({ morning: 5, noon: 11, evening: 17, night: 22 })).toBe(true);
    expect(validStarts({ morning: 5, noon: 5, evening: 17, night: 22 })).toBe(false);
    expect(validStarts({ morning: 5, noon: 11, evening: 17, night: 24 })).toBe(false);
    expect(validStarts({ morning: 5.5, noon: 11, evening: 17, night: 22 })).toBe(false);
  });
});

describe('bad or old input', () => {
  it('refuses missing or implausible parameters', () => {
    for (const patch of [
      { icr: undefined }, { icr: 0 }, { isf: undefined }, { isf: 0 }, { target: undefined },
      { actionHours: 0 }, { maxBolus: NaN }, { blockIcr: { noon: 0 } },
    ] as Partial<BolusSettings>[])
      expect(run({ carbs: 50, glucose: 150, bolus: patch })).toMatchObject({ rounded: 0, warnings: ['missingParams'] });
  });
  it('refuses implausible or non-numeric values', () => {
    for (const o of [{ carbs: NaN }, { carbs: 900 }, { carbs: -5 }, { glucose: NaN }, { glucose: 5000 }])
      expect(run(o)).toMatchObject({ rounded: 0, warnings: ['invalid'] });
  });
  it('warns when parameters are old or undated', () => {
    expect(run({ carbs: 50, glucose: 110, bolus: { updatedAt: ago(181 * 1440) } }).warnings).toEqual(['stale']);
    expect(run({ carbs: 50, glucose: 110, bolus: { updatedAt: undefined } }).warnings).toEqual(['stale']);
  });
});

describe('pump hourly corrections', () => {
  it('counts them from the end of their hour, or from now while it runs', () => {
    const now = new Date('2026-12-15T12:30:00Z');
    const auto = (at: string): Entry => ({ id: at, at, kind: 'insulin', insulin: 'rapid', value: 2, source: 'pump', auto: true });
    expect(insulinOnBoard([auto('2026-12-15T12:00:00Z')], 4, now)).toBe(2);
    expect(insulinOnBoard([auto('2026-12-15T09:00:00Z')], 4, now)).toBeCloseTo(2 * (1 - 2.5 / 4));
  });
});
