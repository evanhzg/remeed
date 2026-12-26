import { describe, expect, it } from 'vitest';
import { hash } from './syncCore';
import { band, type Check, checksToday, cleanCare, complete, CONDITION_IDS, CONDITIONS, dayOf, defOf, forMind, knownConditions, lastDays, lowSpell, MEASURES, needsHelp, pairOk, score, series, summary, telOf, testsFor, testWait, withConditions } from './care';

const at = (day: string, h = 9) => new Date(`${day}T${String(h).padStart(2, '0')}:00:00`).toISOString();
const check = (day: string, values: Record<string, number>, h = 9): Check => ({ id: `${day}-${h}`, kind: 'check', at: at(day, h), values });
const NOW = new Date('2026-12-17T18:00:00').getTime();

describe('conditions', () => {
  it('every condition suggests known measures', () => {
    for (const id of CONDITION_IDS) for (const m of CONDITIONS[id].measures) expect(Object.keys(MEASURES)).toContain(m);
  });
  it('adds what a condition suggests, once, and keeps the order', () => {
    const a = withConditions(null, ['depression']);
    expect(a.measures).toEqual(['mood', 'energy', 'sleep']);
    expect(withConditions(a, ['depression', 'anxiety']).measures).toEqual(['mood', 'energy', 'sleep', 'anxiety']);
  });
  it('removing one drops only what it alone suggested, never an own choice', () => {
    const both = { ...withConditions(null, ['depression', 'hypertension']), custom: [{ id: 'c_1', name: 'Café', kind: 'number' as const }] };
    const mine = { ...both, measures: [...both.measures, 'weight', 'c_1'] };
    expect(withConditions(mine, ['depression']).measures).toEqual(['mood', 'energy', 'sleep', 'weight', 'c_1']);
  });
  it('does not bring back a measure the person turned off', () => {
    const c = { ...withConditions(null, ['depression']), measures: ['mood'] };
    expect(withConditions(c, ['depression', 'diabetes']).measures).toEqual(['mood']);
  });
  it('the newer conditions suggest measures that exist already, and no questionnaire', () => {
    expect(withConditions(null, ['allergy']).measures).toEqual(['breath']);
    expect(withConditions(null, ['parkinson', 'alzheimer']).measures).toEqual(['pain', 'sleep', 'mood']);
    expect(testsFor(withConditions(null, ['adhd', 'parkinson', 'alzheimer', 'allergy']))).toEqual([]);
    expect(cleanCare({ conditions: ['adhd', 'alzheimer'], measures: [], custom: [] })?.conditions).toEqual(['adhd', 'alzheimer']);
  });
  it('keeps a condition a newer version added, so saving here never takes it off the account', () => {
    // As an older version would pull it: an id it doesn't know.
    const raw = { conditions: ['parkinson', 'lupus'], measures: ['pain'], custom: [] };
    const here = cleanCare(raw)!;
    // Read as is: nothing looks changed, so nothing is pushed back.
    expect(hash(here)).toBe(hash(raw));
    expect(knownConditions(here.conditions)).toEqual(['parkinson']);
    // Choosing conditions here keeps it, and it suggests nothing.
    const changed = withConditions(here, ['parkinson', 'asthma']);
    expect(changed.conditions).toEqual(['parkinson', 'asthma', 'lupus']);
    expect(withConditions(here, []).conditions).toEqual(['lupus']);
    expect(forMind(here)).toBe(false);
  });
  it('offers the questionnaires only where they belong', () => {
    expect(testsFor(withConditions(null, ['diabetes', 'migraine']))).toEqual([]);
    expect(testsFor(withConditions(null, ['depression', 'anxiety']))).toEqual(['phq9', 'gad7']);
    expect(forMind(withConditions(null, ['anxiety']))).toBe(true);
    expect(forMind(null)).toBe(false);
  });
  it('cleans what was saved', () => {
    expect(cleanCare(null)).toBeNull();
    expect(cleanCare({ conditions: ['depression', 'nope', 'depression', 'toString', 'constructor', 'Bad id', 3], measures: ['mood', 'x', 'constructor'], custom: [{ id: 'c_1' }], other: 3 })).toEqual({ conditions: ['depression', 'nope'], measures: ['mood'], custom: [] });
  });
  it('knows own measures', () => {
    const custom = [{ id: 'c_1', name: 'Café', kind: 'number' as const, unit: 'tasses' }];
    expect(defOf('c_1', custom)).toMatchObject({ kind: 'number', unit: 'tasses' });
    expect(defOf('c_2', custom)).toBeNull();
    expect(defOf('valueOf', custom)).toBeNull();
  });
});

describe('days', () => {
  it('counts calendar days across the clock changes', () => {
    expect(lastDays(3, new Date('2026-03-30T00:30:00').getTime())).toEqual(['2026-03-28', '2026-03-29', '2026-03-30']);
    expect(lastDays(3, new Date('2026-10-26T23:30:00').getTime())).toEqual(['2026-10-24', '2026-10-25', '2026-10-26']);
  });
  it('averages a day, and leaves a day without a value empty', () => {
    const list = [check('2026-12-17', { mood: 2 }), check('2026-12-17', { mood: 4 }, 17), check('2026-12-15', { energy: 1 })];
    expect(series(list, 'mood', lastDays(3, NOW))).toEqual([
      { day: '2026-12-15', value: null, count: 0 },
      { day: '2026-12-16', value: null, count: 0 },
      { day: '2026-12-17', value: 3, count: 2 },
    ]);
    expect(checksToday(list, NOW)).toHaveLength(2);
  });
  it('compares with the days before, only with enough on both sides', () => {
    const days = lastDays(14, NOW);
    const list = days.map((d, i) => check(d, { mood: i < 7 ? 2 : 4 }));
    expect(summary(list, 'mood', 7, NOW)).toEqual({ avg: 4, min: 4, max: 4, days: 7, change: 2 });
    expect(summary(list.slice(5), 'mood', 7, NOW)!.change).toBeNull();
    expect(summary([], 'mood', 7, NOW)).toBeNull();
    expect(summary([check(dayOf(NOW - 40 * 86_400_000), { mood: 1 })], 'mood', 7, NOW)).toBeNull();
  });
  it('a hard week needs 4 noted days and a low average', () => {
    const days = lastDays(7, NOW);
    expect(lowSpell(days.slice(3).map((d) => check(d, { mood: 2 })), NOW)).toBe(true);
    expect(lowSpell(days.slice(4).map((d) => check(d, { mood: 1 })), NOW)).toBe(false);
    expect(lowSpell(days.map((d, i) => check(d, { mood: i % 2 ? 2 : 3 })), NOW)).toBe(false);
  });
  it('blood pressure goes by two, the higher first', () => {
    expect(pairOk({})).toBe(true);
    expect(pairOk({ sys: 120, dia: 80 })).toBe(true);
    expect(pairOk({ sys: 120 })).toBe(false);
    expect(pairOk({ sys: 80, dia: 120 })).toBe(false);
  });
});

describe('questionnaires', () => {
  it('places a score in its band, at the published limits', () => {
    expect([0, 4, 5, 9, 10, 14, 15, 19, 20, 27].map((n) => band('phq9', n))).toEqual([0, 0, 1, 1, 2, 2, 3, 3, 4, 4]);
    expect([4, 5, 10, 15, 21].map((n) => band('gad7', n))).toEqual([0, 1, 2, 3, 3]);
    expect(score([3, 3, 3, 3, 3, 3, 3, 3, 3])).toBe(27);
  });
  it('needs every answer', () => {
    expect(complete('gad7', [0, 1, 2, 3, 0, 1, 2])).toBe(true);
    expect(complete('gad7', [0, 1, 2, 3, 0, 1])).toBe(false);
    const holes: (number | undefined)[] = new Array(9);
    holes[0] = 1;
    expect(complete('phq9', holes)).toBe(false);
    expect(complete('gad7', [0, 1, 2, 4, 0, 1, 2])).toBe(false);
  });
  it('puts help first on any answer but "never" to the ninth question, even with a low total', () => {
    expect(needsHelp({ kind: 'phq9', answers: [0, 0, 0, 0, 0, 0, 0, 0, 1] })).toBe(true);
    expect(needsHelp({ kind: 'phq9', answers: [3, 3, 3, 3, 3, 3, 3, 3, 0] })).toBe(false);
    expect(needsHelp({ kind: 'gad7', answers: [3, 3, 3, 3, 3, 3, 3] })).toBe(false);
  });
  it('comes back two weeks later', () => {
    const t = { id: 'a', kind: 'phq9' as const, at: at('2026-12-07', 23), answers: [] };
    expect(testWait([t], 'phq9', NOW)).toBe(4);
    expect(testWait([{ ...t, at: at('2026-12-03') }], 'phq9', NOW)).toBe(0);
    expect(testWait([t], 'gad7', NOW)).toBe(0);
  });
});

it('makes a number that can be called', () => {
  expect(telOf('06 12 34 56 78')).toBe('0612345678');
  expect(telOf('+33 6 12 34')).toBe('+3361234');
  expect(telOf('15')).toBe('15');
  expect(telOf('maman')).toBe('');
  expect(telOf(undefined)).toBe('');
});
