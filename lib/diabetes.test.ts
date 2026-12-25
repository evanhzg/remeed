import { describe, expect, it } from 'vitest';
import {
  pumpMatch,
  summarize,
  classify,
  dayRanges,
  DEFAULT_SETTINGS as S,
  defaultTag,
  type Entry,
  formatGlucose,
  fromUnit,
  gmi,
  groupByDay,
  isPlausible,
  parseNumber,
  stats,
  toCsv,
  trend,
} from './diabetes';

const at = (day: number, h: number, m = 0) => new Date(2026, 2, day, h, m).toISOString();
let n = 0;
const g = (value: number, when: string): Entry => ({ id: `e${n++}`, at: when, kind: 'glucose', value });

describe('units', () => {
  it('converts mg/dL and mmol/L with one decimal', () => {
    expect(formatGlucose(180, 'mmol/L')).toBe('10.0');
    expect(formatGlucose(fromUnit(5.6, 'mmol/L'), 'mmol/L')).toBe('5.6');
    expect(formatGlucose(101.4, 'mg/dL')).toBe('101');
  });
  it('parses comma decimals and rejects junk and typos', () => {
    expect(parseNumber('5,6')).toBe(5.6);
    expect(parseNumber('')).toBeUndefined();
    expect(parseNumber('1.2.3')).toBeUndefined();
    expect(isPlausible('glucose', 1200)).toBe(false);
    expect(isPlausible('insulin', 0)).toBe(false);
  });
});

describe('classify', () => {
  it('keeps the bounds in range', () => {
    expect([53, 54, 70, 180, 181, 251].map((v) => classify(v, S))).toEqual(['veryLow', 'low', 'in', 'in', 'high', 'veryHigh']);
  });
  it('treats a typed mmol/L target as in range', () => {
    const mmol = { ...S, unit: 'mmol/L' as const };
    expect(classify(fromUnit(3.9, 'mmol/L'), mmol)).toBe('in');
    expect(classify(fromUnit(10, 'mmol/L'), mmol)).toBe('in');
  });
});

it('guesses a tag from the time of day', () => {
  const tag = (h: number) => defaultTag(new Date(2026, 0, 1, h));
  expect([2, 7, 12, 14, 17, 22].map(tag)).toEqual(['night', 'fasting', 'before_meal', 'after_meal', 'other', 'bedtime']);
});

describe('trend', () => {
  const now = g(160, at(10, 12));
  it('compares with the previous reading within 3 h', () => {
    expect(trend([g(100, at(10, 11)), now], now)).toBe('upFast');
    expect(trend([g(180, at(10, 10)), now], now)).toBe('down');
    expect(trend([g(155, at(10, 11)), now], now)).toBe('flat');
  });
  it('gives no arrow for two typed readings close together (B1-06)', () => {
    expect(trend([g(30, at(10, 11, 59)), now], now)).toBeNull();
    expect(trend([g(100, at(10, 11, 46)), g(100, at(10, 11)), now], now)).toBeNull();
    expect(trend([g(100, at(10, 11, 45)), now], now)).toBe('upFast');
  });
  it('is null without a recent reading', () => {
    expect(trend([g(100, at(10, 8)), now], now)).toBeNull();
    expect(trend([now, g(100, at(10, 13))], now)).toBeNull();
  });
});

it('groups by day with totals', () => {
  const days = groupByDay([
    g(100, at(9, 8)),
    g(200, at(9, 20)),
    { id: 'r', at: at(9, 12), kind: 'insulin', insulin: 'rapid', value: 4.5 },
    { id: 'b', at: at(9, 22), kind: 'insulin', insulin: 'basal', value: 18 },
    { id: 'c', at: at(9, 12), kind: 'carbs', value: 45 },
    g(90, at(10, 7)),
  ]);
  expect(days.map((d) => d.day)).toEqual(['2026-03-10', '2026-03-09']);
  expect(days[1].summary).toEqual({ rapid: 4.5, basal: 18, carbs: 45, count: 2, avg: 150, min: 100, max: 200 });
});

describe('stats', () => {
  const now = new Date(2026, 2, 10, 18);
  it('covers the last N calendar days', () => {
    const r = stats([g(60, at(10, 8)), g(120, at(9, 8)), g(150, at(4, 0)), g(250, at(10, 9)), g(400, at(3, 23))], 7, S, now);
    expect(r).toMatchObject({ count: 4, avg: 145, below: 25, inRange: 50, above: 25, hypos: 1, perDay: 0.6 });
    // Typed readings: no GMI (B1-07, B10-09).
    expect(r.gmi).toBeUndefined();
    expect(r.days).toBe(3);
  });
  it('estimates GMI from 14 days of sensor, not from less', () => {
    const sensor = (days: number) =>
      Array.from({ length: days * 96 }, (_, i): Entry => ({ id: `cl-${i}`, kind: 'glucose', value: 145, at: new Date(now.getTime() - i * 15 * 60_000).toISOString() }));
    expect(stats(sensor(11), 14, S, now).gmi).toBe(Math.round(gmi(145) * 10) / 10);
    expect(stats(sensor(7), 14, S, now).gmi).toBeUndefined();
  });
  it('is empty without readings', () => {
    expect(stats([], 14, S, now)).toEqual({ count: 0, days: 0, below: 0, inRange: 0, above: 0, hypos: 0, perDay: 0 });
  });
});

it('counts each of the last days in ranges, oldest first, the empty ones too', () => {
  const now = new Date(2026, 2, 10, 18);
  const insulin: Entry = { id: 'r', at: at(9, 12), kind: 'insulin', insulin: 'rapid', value: 4 };
  expect(dayRanges([g(60, at(10, 8)), g(120, at(10, 9)), g(250, at(8, 9)), g(100, at(7, 23)), insulin], 3, S, now)).toEqual([
    { day: '2026-03-08', count: 1, below: 0, inRange: 0, above: 1 },
    { day: '2026-03-09', count: 0, below: 0, inRange: 0, above: 0 },
    { day: '2026-03-10', count: 2, below: 1, inRange: 1, above: 0 },
  ]);
});

it('exports CSV oldest first, escaped and formula-safe', () => {
  const csv = toCsv(
    [
      { id: '2', at: at(10, 9, 5), kind: 'insulin', insulin: 'rapid', value: 4 },
      { ...g(100, at(9, 8)), note: '=1+1, "x"', tag: 'fasting' },
    ],
    { ...S, rapidName: 'Novorapid' },
  );
  expect(csv.split('\n')).toEqual([
    'date,time,kind,value,unit,insulin,insulin_name,tag,note',
    `2026-03-09,08:00,glucose,100,mg/dL,,,fasting,"'=1+1, ""x"""`,
    '2026-03-10,09:05,insulin,4,U,rapid,Novorapid,,',
    '',
  ]);
});

describe('pump entries', () => {
  const at = (hm: string) => `2026-12-15T${hm}:00.000Z`;
  const pump = (id: string, hm: string, patch: Partial<Entry> = {}): Entry => ({ id, at: at(hm), kind: 'insulin', insulin: 'rapid', value: 4.5, source: 'pump', ...patch });

  it('counts automatic insulin in the totals and says how much it was', () => {
    const list = [pump('a', '12:00'), pump('b', '12:05', { value: 0.4, auto: true }), pump('c', '12:10', { insulin: 'basal', value: 0.1, auto: true })];
    expect(summarize(list)).toMatchObject({ rapid: 4.9, basal: 0.1, autoRapid: 0.4, autoBasal: 0.1 });
    expect(summarize([pump('a', '12:00')])).not.toHaveProperty('autoRapid');
  });

  it('finds the closest pump entry of the same kind within 15 minutes', () => {
    const list = [pump('far', '11:50'), pump('near', '12:02'), pump('auto', '12:00', { auto: true }), pump('typed', '12:00', { source: undefined })];
    const time = Date.parse(at('12:00'));
    expect(pumpMatch(list, 'insulin', time, 'rapid')?.id).toBe('near');
    expect(pumpMatch(list, 'insulin', time, 'basal')).toBeUndefined();
    expect(pumpMatch(list, 'carbs', time)).toBeUndefined();
    expect(pumpMatch(list, 'insulin', Date.parse(at('12:30')), 'rapid')).toBeUndefined();
  });
});
