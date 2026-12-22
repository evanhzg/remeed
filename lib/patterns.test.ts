import { describe, expect, it } from 'vitest';
import type { Check } from './care';
import type { Entry } from './diabetes';
import { compare, dailyValues, type Days, levelOf, PAIRS, patterns } from './patterns';

const day = (i: number) => `2027-01-${String(i + 1).padStart(2, '0')}`;
const series = (values: number[]) => new Map(values.map((v, i) => [day(i), v]));
const pair = (id: string) => PAIRS.find((p) => p.id === id)!;

describe('patterns', () => {
  it('says nothing before 14 days with both, or 5 on each side', () => {
    expect(compare({ sleep: series([5, 8, 5, 8, 5, 8, 5, 8, 5, 8, 5, 8, 5]), mood: series(Array(13).fill(3)) }, pair('sleep-mood'))).toBeNull();
    // 16 days, but only 3 short nights.
    expect(compare({ sleep: series([5, 5, 5, ...Array(13).fill(8)]), mood: series(Array(16).fill(3)) }, pair('sleep-mood'))).toBeNull();
    expect(compare({ sleep: series(Array(20).fill(7)) }, pair('sleep-mood'))).toBeNull();
  });

  it('compares the two halves of the nights, around the median', () => {
    const sleep = series([5, 5.5, 6, 5, 5.5, 6, 5, 5.5, 8, 8.5, 7.5, 8, 9, 8, 7.5, 8.5]);
    const tir = series([55, 50, 60, 52, 58, 61, 49, 57, 75, 80, 72, 78, 82, 74, 76, 79]);
    const p = compare({ sleep, tir }, pair('sleep-tir'))!;
    expect(p.threshold).toBe(7);
    expect(p.low).toMatchObject({ days: 8 });
    expect(Math.round(p.low.avg)).toBe(55);
    expect(Math.round(p.high.avg)).toBe(77);
    expect(p.days).toBe(16);
    expect(p.level).toBe('clear');
  });

  it('calls no difference "none", and sorts the surest first', () => {
    const sleep = series([5, 8, 5, 8, 5, 8, 5, 8, 5, 8, 5, 8, 5, 8, 5, 8]);
    const mood = series([3, 3, 4, 4, 2, 2, 3, 3, 4, 4, 3, 3, 2, 2, 4, 4]);
    const energy = series([3, 8, 2, 7, 3, 8, 2, 9, 3, 8, 2, 7, 4, 8, 3, 7]);
    const list = patterns({ sleep, mood, energy } as Days);
    expect(list.map((p) => [p.id, p.level])).toEqual([['sleep-energy', 'clear'], ['sleep-mood', 'none']]);
  });

  it('needs a large gap and enough days to be sure', () => {
    expect(levelOf(0.9, 8)).toBe('clear');
    expect(levelOf(-0.9, 7)).toBe('likely');
    expect(levelOf(0.6, 5)).toBe('weak');
    expect(levelOf(0.2, 30)).toBe('none');
  });
});

describe('the daily values', () => {
  const at = (d: string, h: number, m = 0) => new Date(`${d}T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00`).toISOString();
  const now = Date.parse(at('2027-01-20', 23));

  it('takes the last sleep told, the mean mood, and a headache day at 4/10', () => {
    const checks: Check[] = [
      { id: 'a', kind: 'check', at: at('2027-01-10', 8), values: { sleep: 6, mood: 2, headache: 2 } },
      { id: 'b', kind: 'check', at: at('2027-01-10', 20), values: { sleep: 7, mood: 4, headache: 5 } },
      { id: 'c', kind: 'check', at: at('2026-09-01', 8), values: { sleep: 3 } },
    ];
    const d = dailyValues(checks, [], now);
    expect(d.sleep).toEqual(new Map([['2027-01-10', 7]]));
    expect(d.mood?.get('2027-01-10')).toBe(3);
    expect(d.headache?.get('2027-01-10')).toBe(100);
  });

  it('time in range only for sensor days covered 16 h or more; meals are counted', () => {
    const entries: Entry[] = [];
    // 2027-01-12: every 5 min from 02:00 to 23:55, half in range.
    for (let m = 120; m < 1440; m += 5) entries.push({ id: `cl-${m}`, at: at('2027-01-12', Math.floor(m / 60), m % 60), kind: 'glucose', value: m % 10 ? 120 : 250 });
    // 2027-01-13: only the morning.
    for (let m = 360; m < 720; m += 5) entries.push({ id: `cl-b${m}`, at: at('2027-01-13', Math.floor(m / 60), m % 60), kind: 'glucose', value: 120 });
    entries.push({ id: 'm1', at: at('2027-01-12', 12), kind: 'carbs', value: 60 }, { id: 'm2', at: at('2027-01-12', 19), kind: 'carbs', value: 40 });
    const d = dailyValues([], entries, now);
    expect([...d.tir!.keys()]).toEqual(['2027-01-12']);
    expect(Math.round(d.tir!.get('2027-01-12')!)).toBe(50);
    expect(d.meals?.get('2027-01-12')).toBe(2);
  });
});
