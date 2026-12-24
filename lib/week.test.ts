import { describe, expect, it } from 'vitest';
import type { Check } from './care';
import { DEFAULT_SETTINGS, type Entry } from './diabetes';
import type { Goal, Step } from './goals';
import { DAY_MS, type Item } from './predict';
import type { Reminder } from './reminders';
import { weekCardShown, weekKey, weekReview, type WeekInput } from './week';

const local = (s: string) => new Date(s).getTime();
const iso = (s: string) => new Date(local(s)).toISOString();
// A Sunday evening.
const NOW = local('2026-12-13T19:00');
const settings = { ...DEFAULT_SETTINGS, low: 70, high: 180 };
const base: WeekInput = { now: NOW, days: null, entries: [], settings, diabetes: true, checks: [], items: [], reminders: [], goals: [], steps: [] };
const glucose = (at: string, value: number): Entry => ({ id: at, at: iso(at), kind: 'glucose', value });

describe('the weekly review', () => {
  it('has the last 7 days and the 7 before', () => {
    const w = weekReview(base);
    expect(w.days).toEqual(['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13']);
    expect(w.prevDays[0]).toBe('2026-11-30');
    expect(w.prevDays[6]).toBe('2026-12-06');
  });

  it('says nothing of doses, glucose, mood or steps when there are none', () => {
    const w = weekReview(base);
    expect(w.doses).toBeNull();
    expect(w.glucose).toBeNull();
    expect(w.mood).toBeNull();
    expect(w.steps).toBeNull();
    expect(w.closed).toEqual({ cur: 0, prev: 0, perDay: [false, false, false, false, false, false, false] });
  });

  it('compares the share of doses noted and the days closed', () => {
    const days = {
      closed: ['2026-12-13', '2026-12-12', '2026-12-08', '2026-12-01'],
      doses: {
        '2026-12-13': { planned: 2, taken: 2, onTime: 2 },
        '2026-12-12': { planned: 2, taken: 1, onTime: 1 },
        '2026-12-05': { planned: 2, taken: 1, onTime: 0 },
      },
    };
    const w = weekReview({ ...base, days });
    expect(w.doses).toEqual({ cur: 75, prev: 50, taken: 3, planned: 4, perDay: [null, null, null, null, null, 50, 100] });
    expect(w.closed).toMatchObject({ cur: 3, prev: 1 });
    expect(w.rhythm).toEqual({ closed: { days: 3, of: 7 }, onTime: { days: 1, of: 2 } });
  });

  it('compares time in range and average glucose, only for someone who follows it', () => {
    const entries = [glucose('2026-12-13T08:00', 100), glucose('2026-12-12T08:00', 200), glucose('2026-12-03T08:00', 150), glucose('2026-11-20T08:00', 40)];
    const w = weekReview({ ...base, entries });
    expect(w.glucose).toEqual({ tir: { cur: 50, prev: null }, avg: { cur: 150, prev: 150 }, count: 2, perDay: [null, null, null, null, null, 0, 100] });
    expect(weekReview({ ...base, entries, diabetes: false }).glucose).toBeNull();
  });

  it('averages the mood of the days it was noted', () => {
    const check = (at: string, mood: number): Check => ({ id: at, kind: 'check', at: iso(at), values: { mood } });
    const w = weekReview({ ...base, checks: [check('2026-12-13T09:00', 4), check('2026-12-13T20:00', 2), check('2026-12-10T09:00', 5), check('2026-12-02T09:00', 3)] });
    expect(w.mood).toEqual({ cur: 4, prev: 3, perDay: [null, null, null, 5, null, null, 3] });
  });

  it('lists what runs out within 7 days and the appointments ahead', () => {
    const item = (id: string, qty: number, usagePerDay: number) => ({ id, name: id, icon: 'pill', unit: 'pcs', qty, minQty: 0, leadDays: 3, createdAt: 0, usagePerDay }) as Item;
    const w1 = weekReview({ ...base, items: [item('a', 10, 1), item('b', 3, 1), item('c', 100, 1)] });
    expect(w1.runout.map((r) => r.id)).toEqual(['b']);
    expect(w1.runout[0].at).toBe(NOW + 3 * DAY_MS);

    const appt = (id: string, p: Partial<Reminder>): Reminder => ({ id, kind: 'appointment', title: id, enabled: true, ...p });
    const w2 = weekReview({
      ...base,
      reminders: [
        appt('dentist', { at: iso('2026-12-15T10:00'), practitioner: 'Dr A' }),
        appt('blood', { nextDue: '2026-12-17', everyDays: 91 }),
        appt('far', { at: iso('2026-12-28T10:00') }),
        appt('past', { at: iso('2026-12-10T10:00') }),
        { id: 'pill', kind: 'custom', title: 'Pill', time: '08:00', enabled: true },
      ],
    });
    expect(w2.appointments.map((a) => [a.id, a.timed])).toEqual([
      ['dentist', true],
      ['blood', false],
    ]);
    expect(w2.appointments[0].practitioner).toBe('Dr A');
  });

  it('counts the goal steps done this week and the one before', () => {
    const goal = { id: 'g', title: 'Marcher', accent: 'blue', createdAt: 0, updatedAt: 0 } as Goal;
    const step = (id: string, doneAt?: number, goalId = 'g'): Step => ({ id, goalId, title: id, kind: 'check', done: !!doneAt, doneAt, createdAt: 0, updatedAt: 0 });
    const w = weekReview({
      ...base,
      goals: [goal],
      steps: [step('a', local('2026-12-13T10:00')), step('b', local('2026-12-07T00:10')), step('c', local('2026-12-06T23:50')), step('d'), step('e', local('2026-12-13T10:00'), 'gone')],
    });
    expect(w.steps).toEqual({ cur: 2, prev: 1, titles: ['a', 'b'] });
  });
});

describe('the card on Today', () => {
  it('shows on Sunday from 18:00 and all of Monday', () => {
    expect(weekCardShown(local('2026-12-13T17:59'))).toBe(false);
    expect(weekCardShown(local('2026-12-13T18:00'))).toBe(true);
    expect(weekCardShown(local('2026-12-14T23:00'))).toBe(true);
    expect(weekCardShown(local('2026-12-15T08:00'))).toBe(false);
    expect(weekCardShown(local('2026-12-12T20:00'))).toBe(false);
  });

  it('belongs to the Sunday it opens on', () => {
    expect(weekKey(local('2026-12-13T18:00'))).toBe('2026-12-13');
    expect(weekKey(local('2026-12-14T09:00'))).toBe('2026-12-13');
    expect(weekKey(local('2026-12-19T23:00'))).toBe('2026-12-13');
    // Across the end of summer time (Sunday 2026-10-25).
    expect(weekKey(local('2026-10-26T00:30'))).toBe('2026-10-25');
  });
});
