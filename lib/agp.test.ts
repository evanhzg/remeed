import { describe, expect, it } from 'vitest';
import { agp, lowSpells, percentile, runs, wholePercents } from './agp';
import type { Entry } from './diabetes';

const now = new Date('2027-01-28T23:59:00').getTime();
/** One sensor reading every `step` minutes for `days` days up to now. */
const sensor = (days: number, value: (t: Date) => number, step = 5): Entry[] => {
  const out: Entry[] = [];
  for (let t = now - days * 86_400_000 + 60_000; t <= now; t += step * 60_000) out.push({ id: `cl-${t}`, at: new Date(t).toISOString(), kind: 'glucose', value: value(new Date(t)) });
  return out;
};

describe('the figures', () => {
  it('nothing measured: no report', () => {
    expect(agp([], 14, 'mg/dL', now)).toBeNull();
    expect(agp([{ id: 'a', at: new Date(now).toISOString(), kind: 'carbs', value: 30 }], 14, 'mg/dL', now)).toBeNull();
  });
  it('a steady sensor', () => {
    const a = agp(sensor(14, () => 120), 14, 'mg/dL', now)!;
    expect(a).toMatchObject({ source: 'sensor', days: 14, avg: 120, cv: 0, lows: 0, partial: false });
    expect(a.ranges.in).toBeCloseTo(100);
    expect(a.gmi).toBeCloseTo(6.18, 2);
    expect(a.coverage).toBeGreaterThan(99);
    expect(a.profiles).toHaveLength(14);
    expect(a.curve).toHaveLength(49);
    expect(a.curve[0]).toEqual({ m: 0, p5: 120, p25: 120, p50: 120, p75: 120, p95: 120 });
    expect(a.curve[48]?.m).toBe(1440);
  });
  it('a reading every 15 minutes covers the time as well', () => expect(agp(sensor(14, () => 120, 15), 14, 'mg/dL', now)!.coverage).toBeGreaterThan(99));
  it('half the period measured: partial', () => {
    const a = agp(sensor(7, () => 120), 14, 'mg/dL', now)!;
    expect(a.coverage).toBeCloseTo(50, 0);
    expect(a.partial).toBe(true);
  });
  it('the ranges are the international ones, edges in range', () => {
    const values = [53, 54, 69, 70, 180, 181, 250, 251];
    let i = 0;
    const a = agp(sensor(1, () => values[i++ % 8]), 1, 'mg/dL', now)!;
    expect(wholePercents(a.ranges)).toEqual({ veryHigh: 13, high: 25, in: 25, low: 25, veryLow: 12 });
  });
  it('spread: 100 and 200 in turn', () => {
    let i = 0;
    expect(agp(sensor(14, () => (i++ % 2 ? 100 : 200)), 14, 'mg/dL', now)!.cv).toBeCloseTo(33.3, 1);
  });
  it('typed readings alone: no curve, no coverage; next to a sensor they are left out', () => {
    const typed: Entry = { id: 'x', at: new Date(now - 60_000).toISOString(), kind: 'glucose', value: 300 };
    expect(agp([typed], 14, 'mg/dL', now)).toMatchObject({ source: 'manual', coverage: null, lows: null, curve: [], partial: true, avg: 300 });
    expect(agp([typed, ...sensor(14, () => 120)], 14, 'mg/dL', now)!.avg).toBe(120);
  });
});

describe('the curve', () => {
  it('follows the hour', () => {
    const a = agp(sensor(14, (t) => (t.getHours() < 12 ? 100 : 200)), 14, 'mg/dL', now)!;
    expect(a.curve[12]!.p50).toBe(100);
    expect(a.curve[36]!.p50).toBe(200);
  });
  it('needs 3 days at that hour, and leaves a hole otherwise', () => {
    expect(runs(agp(sensor(2, () => 120), 14, 'mg/dL', now)!.curve)).toEqual([]);
    const a = agp(sensor(14, () => 120).filter((e) => new Date(e.at).getHours() !== 10), 14, 'mg/dL', now)!;
    expect(runs(a.curve).map((r) => [r[0].m, r[r.length - 1].m])).toEqual([[0, 600], [660, 1440]]);
  });
  it('percentiles fall between two values', () => {
    expect(percentile([10, 20], 50)).toBe(15);
    expect(percentile([7], 95)).toBe(7);
  });
});

describe('low spells', () => {
  const at = (...v: number[]) => v.map((x, i) => ({ t: i * 300_000, v: x }));
  it('15 minutes at least', () => {
    expect(lowSpells(at(100, 65, 65, 65, 100))).toBe(0);
    expect(lowSpells(at(100, 65, 65, 65, 65, 100))).toBe(1);
  });
  it('a short climb back doesn’t make two, a long one does', () => {
    expect(lowSpells(at(60, 60, 60, 60, 75, 60, 60, 60, 60))).toBe(1);
    expect(lowSpells(at(60, 60, 60, 60, 90, 90, 90, 90, 60, 60, 60, 60))).toBe(2);
  });
  it('a hole in the data ends it', () => expect(lowSpells([{ t: 0, v: 60 }, { t: 3_600_000, v: 60 }])).toBe(0));
});

it('whole percentages add up to 100', () => {
  const r = wholePercents({ veryLow: 0.4, low: 3.3, in: 70.4, high: 20.5, veryHigh: 5.4 });
  expect(Object.values(r).reduce((a, b) => a + b)).toBe(100);
  expect(r.high).toBe(21);
});

describe('GMI and variability need enough sensor data', () => {
  it('has none from a few typed readings, or a few days of sensor', () => {
    const typed: Entry[] = [{ id: 'a', kind: 'glucose', value: 95, at: new Date(now - 3_600_000).toISOString() }];
    expect(agp(typed, 14, 'mg/dL', now)).toMatchObject({ gmi: null, cv: null, count: 1 });
    expect(agp(sensor(7, () => 120), 14, 'mg/dL', now)).toMatchObject({ gmi: null, cv: null });
    expect(agp(sensor(11, () => 120), 14, 'mg/dL', now)!.gmi).not.toBeNull();
  });
});
