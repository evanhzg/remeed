import { describe, expect, it } from 'vitest';
import { cgmTrend, mergeReadings, withReadings, type Reading } from './cgm';
import type { Entry } from './diabetes';

const NOW = Date.parse('2026-12-16T12:00:00Z');
const r = (min: number, value: number): Reading => {
  const at = new Date(NOW - min * 60_000).toISOString();
  return { id: `cl-${Math.round(Date.parse(at) / 300_000)}`, at, value };
};

describe('mergeReadings', () => {
  it('adds, replaces by id, sorts oldest first and drops readings past 30 days', () => {
    const old = r(31 * 24 * 60, 100);
    const a = r(10, 120);
    const b = r(5, 130);
    const merged = mergeReadings([old, b], [a, { ...b, value: 131 }], NOW);
    expect(merged.map((x) => x.value)).toEqual([120, 131]);
  });
});

describe('withReadings', () => {
  it('puts sensor readings among the manual entries, newest first', () => {
    const manual: Entry = { id: 'm1', at: new Date(NOW - 7 * 60_000).toISOString(), kind: 'glucose', value: 140 };
    const list = withReadings([manual], [r(10, 120), r(5, 130)]);
    expect(list.map((e) => e.value)).toEqual([130, 140, 120]);
    expect(withReadings([manual], [])).toEqual([manual]);
  });
});

describe('cgmTrend', () => {
  it('reads the rate over about 15 minutes', () => {
    expect(cgmTrend([r(15, 100), r(10, 102), r(5, 104), r(0, 106)])).toBe('flat');
    expect(cgmTrend([r(15, 100), r(10, 110), r(5, 120), r(0, 125)])).toBe('up');
    expect(cgmTrend([r(15, 160), r(10, 140), r(5, 120), r(0, 100)])).toBe('downFast');
    expect(cgmTrend([r(10, 150), r(0, 135)])).toBe('down');
  });

  it('has no arrow without a reading 10 to 25 minutes earlier', () => {
    expect(cgmTrend([r(5, 100), r(0, 110)])).toBeNull();
    expect(cgmTrend([r(40, 100), r(0, 110)])).toBeNull();
    expect(cgmTrend([])).toBeNull();
  });
});
