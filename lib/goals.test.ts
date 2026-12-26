import { describe, expect, it } from 'vitest';
import {
  addDays, dayIn, daysBetween, dueState, dueSteps, type Goal, goalProgress, isDay, nextDue, parseAmount, parseStepLines, parseStops, postponeDay, postponePatch,
  sortGoals, type Step, stepProgress, stepsOf, stepsToRemind, weekday, withDone,
} from './goals';

const goal = (id: string, p: Partial<Goal> = {}): Goal => ({ id, title: id, accent: 'blue', createdAt: 1, updatedAt: 1, ...p });
const step = (id: string, p: Partial<Step> = {}): Step => ({ id, goalId: 'g', title: id, kind: 'check', createdAt: 1, updatedAt: 1, ...p });

describe('progress', () => {
  it('counts a checkbox as 0 or 1', () => {
    expect(stepProgress(step('a'))).toBe(0);
    expect(stepProgress(step('a', { done: true }))).toBe(1);
  });

  it('places a slider on its stops', () => {
    const stops = ['à faire', 'brouillon', 'envoyé', 'répondu'];
    expect(stepProgress(step('s', { kind: 'slider', stops, stop: 0 }))).toBe(0);
    expect(stepProgress(step('s', { kind: 'slider', stops, stop: 2 }))).toBeCloseTo(2 / 3);
    expect(stepProgress(step('s', { kind: 'slider', stops, stop: 3 }))).toBe(1);
    // Out of range after the stops were edited: clamped.
    expect(stepProgress(step('s', { kind: 'slider', stops: ['a', 'b'], stop: 5 }))).toBe(1);
    expect(stepProgress(step('s', { kind: 'slider', stops: ['a'], stop: 0 }))).toBe(0);
  });

  it('caps counters and numbers at their target', () => {
    expect(stepProgress(step('c', { kind: 'counter', value: 3, target: 8 }))).toBe(3 / 8);
    expect(stepProgress(step('c', { kind: 'counter', value: 9, target: 8 }))).toBe(1);
    expect(stepProgress(step('n', { kind: 'number', value: 4.5, target: 10, unit: 'km' }))).toBe(0.45);
    expect(stepProgress(step('n', { kind: 'number', value: 4, target: 0 }))).toBe(0);
    expect(stepProgress(step('n', { kind: 'number', value: -2, target: 10 }))).toBe(0);
  });

  it('averages the steps of a goal', () => {
    expect(goalProgress([])).toBe(0);
    expect(goalProgress([step('a', { done: true }), step('b'), step('c', { kind: 'counter', value: 1, target: 2 })])).toBe(0.5);
  });

  it('stamps doneAt on reaching 100 % and clears it below', () => {
    const c = step('c', { kind: 'counter', value: 7, target: 8 });
    expect(withDone(c, { value: 8 }, 100)).toEqual({ value: 8, doneAt: 100 });
    const done = { ...c, value: 8, doneAt: 100 };
    expect(withDone(done, { value: 9 }, 200)).toEqual({ value: 9 }); // still done: keeps the first date
    expect(withDone(done, { value: 7 }, 300)).toEqual({ value: 7, doneAt: undefined });
    expect(withDone(c, { value: 6 }, 400)).toEqual({ value: 6 });
  });
});

describe('sorting', () => {
  it('sorts goals by priority, then target day, then manual order', () => {
    const goals = [
      goal('none-early', { target: '2026-12-20', order: 1 }),
      goal('low', { priority: 'low', order: 2 }),
      goal('high-late', { priority: 'high', target: '2027-03-01', order: 3 }),
      goal('high-undated', { priority: 'high', order: 4 }),
      goal('high-soon', { priority: 'high', target: '2027-01-01', order: 5 }),
      goal('normal-b', { priority: 'normal', order: 7 }),
      goal('normal-a', { priority: 'normal', order: 6 }),
    ];
    expect(sortGoals(goals).map((g) => g.id)).toEqual(['high-soon', 'high-late', 'high-undated', 'normal-a', 'normal-b', 'low', 'none-early']);
  });

  it('keeps a goal’s steps in their manual order', () => {
    const all = [step('b', { order: 2 }), step('x', { goalId: 'other', order: 0 }), step('a', { order: 1 }), step('c', { createdAt: 5 })];
    expect(stepsOf(all, 'g').map((s) => s.id)).toEqual(['a', 'b', 'c']);
  });

  it('finds the next step by date, then priority, then order', () => {
    const steps = [
      step('later', { due: '2026-12-20' }),
      step('undated'),
      step('soon-low', { due: '2026-12-18', priority: 'low', order: 1 }),
      step('soon-high', { due: '2026-12-18', priority: 'high', order: 2 }),
      step('done', { due: '2026-12-10', done: true }),
    ];
    expect(nextDue(steps)?.id).toBe('soon-high');
    expect(nextDue([step('a')])).toBeUndefined();
  });
});

describe('calendar days', () => {
  it('adds days across months, years and leap days', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDays('2027-03-01', -1)).toBe('2027-02-28');
    expect(daysBetween('2026-12-16', '2027-01-02')).toBe(17);
  });

  it('checks a day is real', () => {
    expect(isDay('2026-12-16')).toBe(true);
    expect(isDay('2026-02-30')).toBe(false);
    expect(isDay('16/12/2026')).toBe(false);
    expect(isDay(undefined)).toBe(false);
  });

  it('reads the day in the person’s time zone, across daylight saving', () => {
    // 23:30 UTC on the 15th is already the 16th in Paris (UTC+1), still the 15th in New York.
    expect(dayIn('Europe/Paris', Date.parse('2026-12-15T23:30:00Z'))).toBe('2026-12-16');
    expect(dayIn('America/New_York', Date.parse('2026-12-15T23:30:00Z'))).toBe('2026-12-15');
    // Spring forward in Paris (29 March 2026, 02:00 → 03:00): 22:30 UTC the night before is 00:30 on the 29th (UTC+2 after).
    expect(dayIn('Europe/Paris', Date.parse('2026-03-28T22:30:00Z'))).toBe('2026-03-28');
    expect(dayIn('Europe/Paris', Date.parse('2026-03-28T23:30:00Z'))).toBe('2026-03-29');
    expect(dayIn('Europe/Paris', Date.parse('2026-03-29T22:30:00Z'))).toBe('2026-03-30');
    // Fall back (25 October 2026): 22:30 UTC is 23:30 Paris (UTC+1) on the 25th.
    expect(dayIn('Europe/Paris', Date.parse('2026-10-24T22:30:00Z'))).toBe('2026-10-25');
    expect(dayIn('Europe/Paris', Date.parse('2026-10-25T22:30:00Z'))).toBe('2026-10-25');
  });

  it('postpones by calendar days, so a DST night is still one day', () => {
    expect(postponeDay('tomorrow', '2026-03-28')).toBe('2026-03-29');
    expect(postponeDay('tomorrow', '2026-10-24')).toBe('2026-10-25');
    expect(postponeDay('nextWeek', '2026-03-26')).toBe('2026-03-30');
  });
});

describe('postpone', () => {
  // 14 Dec 2026 is a Monday.
  const days = ['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20'];

  it('knows the weekdays', () => {
    expect(days.map(weekday)).toEqual([1, 2, 3, 4, 5, 6, 0]);
  });

  it('sends "this weekend" to the coming Saturday, Sunday on a Saturday, next Saturday on a Sunday', () => {
    expect(days.map((d) => postponeDay('weekend', d))).toEqual([
      '2026-12-19', '2026-12-19', '2026-12-19', '2026-12-19', '2026-12-19', '2026-12-20', '2026-12-26',
    ]);
  });

  it('sends "next week" to the coming Monday, a week later on a Monday', () => {
    expect(days.map((d) => postponeDay('nextWeek', d))).toEqual([
      '2026-12-21', '2026-12-21', '2026-12-21', '2026-12-21', '2026-12-21', '2026-12-21', '2026-12-21',
    ]);
  });

  it('crosses the year', () => {
    expect(postponeDay('weekend', '2026-12-31')).toBe('2027-01-02');
    expect(postponeDay('nextWeek', '2026-12-31')).toBe('2027-01-04');
    expect(postponeDay('tomorrow', '2026-12-31')).toBe('2027-01-01');
  });

  it('takes a picked day, and "someday" clears it', () => {
    expect(postponeDay('pick', '2026-12-16', '2027-02-01')).toBe('2027-02-01');
    expect(postponeDay('pick', '2026-12-16', 'nope')).toBeUndefined();
    expect(postponeDay('someday', '2026-12-16')).toBeUndefined();
  });

  it('counts a push-back only when a dated step moves', () => {
    expect(postponePatch({ due: '2026-12-16' }, 'tomorrow', '2026-12-16')).toEqual({ due: '2026-12-17', postponed: 1 });
    expect(postponePatch({ due: '2026-12-16', postponed: 2 }, 'someday', '2026-12-16')).toEqual({ due: undefined, postponed: 3 });
    // Planning an undated step is not a push-back.
    expect(postponePatch({}, 'tomorrow', '2026-12-16')).toEqual({ due: '2026-12-17', postponed: 0 });
    expect(postponePatch({ due: '2026-12-17', postponed: 1 }, 'tomorrow', '2026-12-16')).toEqual({ due: '2026-12-17', postponed: 1 });
  });
});

describe('due', () => {
  const today = '2026-12-16';
  it('tells late, today, tomorrow and later apart', () => {
    expect(dueState({ due: '2026-12-15' }, today)).toBe('overdue');
    expect(dueState({ due: today }, today)).toBe('today');
    expect(dueState({ due: '2026-12-17' }, today)).toBe('tomorrow');
    expect(dueState({ due: '2027-01-01' }, today)).toBe('later');
    expect(dueState({}, today)).toBeUndefined();
  });

  it('lists the steps of the day of active goals, late first', () => {
    const goals = [goal('g'), goal('old', { archived: true })];
    const steps = [
      step('today', { due: today }),
      step('late', { due: '2026-12-10' }),
      step('tomorrow', { due: '2026-12-17' }),
      step('done', { due: today, done: true }),
      step('archived', { goalId: 'old', due: today }),
      step('orphan', { goalId: 'gone', due: today }),
    ];
    expect(dueSteps(goals, steps, today).map((s) => s.id)).toEqual(['late', 'today']);
  });

  it('reminds of steps due today with the reminder on, not done', () => {
    const goals = [goal('g'), goal('old', { archived: true })];
    const steps = [
      step('on', { due: today, remind: true }),
      step('off', { due: today }),
      step('late', { due: '2026-12-15', remind: true }),
      step('done', { kind: 'counter', value: 3, target: 3, due: today, remind: true }),
      step('archived', { goalId: 'old', due: today, remind: true }),
    ];
    expect(stepsToRemind(goals, steps, today).map((s) => s.id)).toEqual(['on']);
  });
});

describe('editing', () => {
  it('reads named stops', () => {
    expect(parseStops('à faire\n brouillon \n\nenvoyé, relu\nrépondu')).toEqual(['à faire', 'brouillon', 'envoyé, relu', 'répondu']);
    expect(parseStops('seul')).toBeUndefined();
    expect(parseStops('1\n2\n3\n4\n5\n6\n7\n8\n9\n10\n11\n12')).toHaveLength(10);
  });

  it('reads amounts with a comma or a dot', () => {
    expect(parseAmount('4,5')).toBe(4.5);
    expect(parseAmount('10')).toBe(10);
    expect(parseAmount('')).toBeUndefined();
    expect(parseAmount('-1')).toBeUndefined();
    expect(parseAmount('abc')).toBeUndefined();
  });
  it('reads "1,000" as a thousand outside French', () => {
    expect(parseAmount('1,000', false)).toBe(1000);
    expect(parseAmount('12,500.5', false)).toBe(12500.5);
    expect(parseAmount('4,5', false)).toBe(4.5);
    expect(parseAmount('1,000', true)).toBe(1);
  });
});

describe('parseStepLines', () => {
  it('takes one step per line, trimmed, without empty lines, commas kept, 50 at most', () => {
    expect(parseStepLines(' Lait, œufs \r\n\n   \nPain\n')).toEqual(['Lait, œufs', 'Pain']);
    expect(parseStepLines('')).toEqual([]);
    expect(parseStepLines(Array.from({ length: 60 }, (_, i) => `s${i}`).join('\n'))).toHaveLength(50);
  });
});

import { chapterNames, cleanChapter, groupSteps, timeBucket } from './goals';

describe('chapters and sub-groups', () => {
  const mk = (id: string, o: Partial<Step> = {}): Step => ({ id, goalId: 'g', title: id, kind: 'check', createdAt: Number(id.replace(/\D/g, '')) || 1, updatedAt: 1, ...o });
  const steps = [mk('s1', { chapter: 'Santé', done: true }), mk('s2', { chapter: 'Santé' }), mk('s3', { chapter: 'Maison', due: '2026-12-17' }), mk('s4', { priority: 'high', due: '2026-12-10' })];

  it('cleans a chapter name', () => {
    expect(cleanChapter('  Santé \n du  mois ')).toBe('Santé du mois');
    expect(cleanChapter('  ')).toBeUndefined();
    expect(cleanChapter('x'.repeat(90))).toHaveLength(40);
  });
  it('lists chapters in order of their first step', () => expect(chapterNames(steps)).toEqual(['Santé', 'Maison']));
  it('groups by chapter with its own progress; loose steps last', () => {
    const g = groupSteps(steps, 'chapter', '2026-12-17');
    expect(g.map((x) => x.key)).toEqual(['Santé', 'Maison', '']);
    expect(g[0]).toMatchObject({ done: 1, progress: 0.5 });
    expect(g[2].steps.map((s) => s.id)).toEqual(['s4']);
  });
  it('one group for all, none for no steps', () => {
    expect(groupSteps(steps, 'all', '2026-12-17')).toHaveLength(1);
    expect(groupSteps([], 'chapter', '2026-12-17')).toEqual([]);
  });
  it('buckets by time', () => {
    expect(timeBucket('2026-12-10', '2026-12-17')).toBe('late');
    expect(timeBucket('2026-12-17', '2026-12-17')).toBe('today');
    expect(timeBucket('2026-12-24', '2026-12-17')).toBe('week');
    expect(timeBucket('2026-12-25', '2026-12-17')).toBe('later');
    expect(timeBucket(undefined, '2026-12-17')).toBe('none');
    expect(groupSteps(steps, 'time', '2026-12-17').map((x) => x.key)).toEqual(['late', 'today', 'none']);
  });
  it('groups by priority, highest first', () => expect(groupSteps(steps, 'priority', '2026-12-17').map((x) => x.key)).toEqual(['high', 'none']));
});
