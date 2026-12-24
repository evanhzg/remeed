import { describe, expect, it } from 'vitest';
import { type BolusSettings, computeBolus, DEFAULT_BOLUS } from './bolus';
import { DEFAULT_SETTINGS, type Entry } from './diabetes';
import { doseLimit, doseToConfirm, escalation, recentLow } from './medSafety';

const now = new Date(2027, 0, 12, 10, 0);
const ago = (min: number) => new Date(now.getTime() - min * 60_000).toISOString();
const reading = (value: number, min: number, id = `g${value}-${min}`): Entry => ({ id, kind: 'glucose', value, at: ago(min) });
const bolus: BolusSettings = { ...DEFAULT_BOLUS, enabled: true, acknowledged: true, icr: 10, isf: 50, target: 110, updatedAt: ago(60) };
const run = (entries: Entry[], glucose?: number) => computeBolus({ carbs: 60, glucose, entries, bolus, diabetes: DEFAULT_SETTINGS, now });

describe('no suggestion after a recent low (B10-01)', () => {
  it('refuses a meal dose 5 minutes after 48 mg/dL', () => {
    const r = run([reading(48, 5)]);
    expect(r).toMatchObject({ rounded: 0, total: 0, warnings: ['recentHypo'] });
    expect(r.low?.value).toBe(48);
  });
  it('holds for an hour, whatever was read or typed since', () => {
    expect(run([reading(48, 59), reading(120, 5)]).warnings).toEqual(['recentHypo']);
    expect(run([reading(48, 5)], 130).warnings).toEqual(['recentHypo']);
    expect(run([reading(48, 61)]).rounded).toBe(6);
  });
  it('sees a low from the sensor, and keeps the newest one', () => {
    expect(recentLow([reading(60, 30), reading(65, 2, 'cl-1')], DEFAULT_SETTINGS, now)?.value).toBe(65);
    expect(recentLow([reading(70, 5), { id: 'c', kind: 'carbs', value: 15, at: ago(1) }], DEFAULT_SETTINGS, now)).toBeUndefined();
  });
});

describe('a big rapid dose is confirmed (B10-07)', () => {
  const rapid = (value: number) => [{ kind: 'insulin', value, insulin: 'rapid' }];
  it('uses the maximum bolus once saved, 25 U otherwise', () => {
    expect(doseLimit(bolus)).toBe(15);
    expect(doseLimit(DEFAULT_BOLUS)).toBe(25);
    expect(doseToConfirm(rapid(80), bolus)).toBe(80);
    expect(doseToConfirm(rapid(15), bolus)).toBeUndefined();
    expect(doseToConfirm(rapid(20), DEFAULT_BOLUS)).toBeUndefined();
    expect(doseToConfirm(rapid(26), DEFAULT_BOLUS)).toBe(26);
  });
  it('asks nothing for basal or carbs', () => {
    expect(doseToConfirm([{ kind: 'insulin', value: 40, insulin: 'basal' }, { kind: 'carbs', value: 80 }], bolus)).toBeUndefined();
  });
});

describe('very low and very high readings (B10-08)', () => {
  it('escalates beyond the very low and very high limits only', () => {
    expect([48, 53, 54, 65, 110, 250, 251, 480].map((v) => escalation(v, DEFAULT_SETTINGS))).toEqual(['veryLow', 'veryLow', undefined, undefined, undefined, undefined, 'veryHigh', 'veryHigh']);
  });
  it('keeps under 54 severe whatever the person’s own limit', () => {
    expect(escalation(48, { ...DEFAULT_SETTINGS, veryLow: 40 })).toBe('veryLow');
  });
});
