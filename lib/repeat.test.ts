import { describe, expect, it } from 'vitest';
import { calendar } from './calendar';
import { listDate } from './dates';
import { planPushes } from './pushPlan';
import { staleIntakeDays } from './consume';
import type { Item } from './predict';
import type { Move } from './store';
import { addMonthsTo, cycleDays, doneOn, missedRing, nextAppointment, nextRoutine, previousRing, type Reminder, resolve, toIcs } from './reminders';
import { visitToday } from './visits';

const local = (s: string) => new Date(s).getTime();
const day = (ms: number) => new Date(ms).toLocaleDateString('sv-SE');
const routine = (patch: Partial<Reminder>): Reminder => ({ id: 'r', kind: 'custom', title: 'Eau', time: '08:00', everyDays: 1, enabled: true, ...patch });

// 2027-01-12 is a Tuesday.
const NOW = local('2027-01-12T10:00:00');

describe('chosen days of the week (R069)', () => {
  const mwf = routine({ weekdays: [1, 3, 5], nextDue: '2027-01-11' });

  it('rings on those days only', () => {
    expect(day(nextRoutine(mwf, NOW)!)).toBe('2027-01-13');
    expect(day(previousRing(mwf, NOW)!)).toBe('2027-01-11');
    const events = calendar({ now: NOW, reminders: [mwf] }, '2027-01-12', '2027-01-20');
    expect([...events.keys()]).toEqual(['2027-01-13', '2027-01-15', '2027-01-18', '2027-01-20']);
  });

  it('keeps an unanswered one late until the next day it rings', () => {
    expect(day(missedRing({ ...mwf, since: '2027-01-01T00:00:00Z' }, { now: NOW })!)).toBe('2027-01-11');
    expect(missedRing({ ...mwf, since: '2027-01-01T00:00:00Z' }, { now: local('2027-01-13T09:00:00') })).toBeNull();
  });

  it('is pushed on a chosen day, not on another', () => {
    const at = (iso: string) => planPushes({ now: Date.parse(iso), tz: 'UTC', lang: 'fr', reminders: [mwf], entries: [], items: [] });
    expect(at('2027-01-12T08:01:00Z')).toEqual([]);
    expect(at('2027-01-13T08:01:00Z').map((p) => p.title)).toEqual(['Eau']);
  });

  it('reads an older reminder as before', () => {
    const old = routine({ everyDays: 3, nextDue: '2027-01-11' });
    expect(day(nextRoutine(old, NOW)!)).toBe('2027-01-14');
  });
});

describe('by the month (R069)', () => {
  const monthly = routine({ everyDays: 30, everyMonths: 1, monthDay: 31, nextDue: '2027-01-31' });

  it('falls on the same day, or the last of a shorter month', () => {
    expect(addMonthsTo('2027-01-31', 1)).toBe('2027-02-28');
    expect(day(nextRoutine(monthly, local('2027-02-01T10:00:00'))!)).toBe('2027-02-28');
    expect(day(nextRoutine(monthly, local('2027-03-01T10:00:00'))!)).toBe('2027-03-31');
    expect(day(previousRing(monthly, local('2027-03-01T10:00:00'))!)).toBe('2027-02-28');
  });

  it('gives a dated one its next date on the same day of the month, done early or late', () => {
    const r: Reminder = { id: 'p', kind: 'custom', title: 'Pipette', enabled: true, everyDays: 30, everyMonths: 1, monthDay: 1, nextDue: '2027-02-01' };
    expect(doneOn(r, local('2027-01-29T12:00:00')).nextDue).toBe('2027-03-01');
    expect(doneOn(r, local('2027-02-03T12:00:00')).nextDue).toBe('2027-03-01');
  });

  it('keeps a yearly appointment on its date', () => {
    const r: Reminder = { id: 'a', kind: 'appointment', title: 'Dentiste', enabled: true, everyMonths: 12, everyDays: 365, at: new Date('2027-03-09T09:30:00').toISOString() };
    expect(day(nextAppointment(r, local('2027-03-10T10:00:00'))!)).toBe('2028-03-09');
    expect(cycleDays(r)).toBe(365);
  });

  it('says so to the phone calendar', () => {
    const ics = (r: Reminder) => toIcs([resolve(r, { now: NOW })], { now: NOW });
    expect(ics(monthly)).toContain('RRULE:FREQ=MONTHLY;INTERVAL=1;BYMONTHDAY=28,29,30,31;BYSETPOS=-1');
    expect(ics(routine({ weekdays: [1, 5] }))).toContain('RRULE:FREQ=WEEKLY;BYDAY=MO,FR');
  });
});

describe('a weekly medicine by chosen day (R069)', () => {
  const item = { id: 'm', name: 'Méthotrexate', icon: 'medkit-outline', type: 'medication', unit: 'comprimés', qty: 20, minQty: 0, leadDays: 7, createdAt: local('2027-01-01T09:00:00') } as Item;
  const mondays = routine({ itemId: 'm', uses: 1, weekdays: [1] });
  const ticked: Move[] = [{ id: 'x', itemId: 'm', delta: -1, reason: 'use', reminderId: 'r', at: local('2027-01-11T08:00:00') }];

  it('is not asked about between two of its days, only once one is missed', () => {
    expect(staleIntakeDays(item, [mondays], ticked, local('2027-01-14T10:00:00'))).toBeNull();
    expect(staleIntakeDays(item, [mondays], ticked, local('2027-01-21T10:00:00'))).toBe(10);
  });
});

describe('a month day an older app left behind (R069)', () => {
  // Saved here on the 1st, then moved to the 20th by an app that knows nothing of monthDay.
  const moved = routine({ everyDays: 30, everyMonths: 1, monthDay: 1, nextDue: '2027-01-20' });

  it('gives way to the date itself', () => {
    expect(day(nextRoutine(moved, local('2027-01-21T10:00:00'))!)).toBe('2027-02-20');
    expect(doneOn({ ...moved, time: undefined }, local('2027-01-20T12:00:00')).nextDue).toBe('2027-02-20');
  });

  it('still holds for the end of a shorter month', () => {
    expect(day(nextRoutine({ ...moved, monthDay: 31, nextDue: '2027-02-28' }, local('2027-03-01T10:00:00'))!)).toBe('2027-03-31');
  });
});

describe('dates in lists (R015, R067)', () => {
  it('always has the month, and the year when it is another one', () => {
    expect(listDate(local('2027-03-09T12:00:00'), NOW)).toMatch(/Mar/);
    expect(listDate(local('2027-03-09T12:00:00'), NOW)).not.toContain('2027');
    expect(listDate(local('2020-01-01T12:00:00'), NOW)).toContain('2020');
  });
});

describe('a personal appointment (R065)', () => {
  it('has no visit to prepare', () => {
    const r: Reminder = { id: 'm', kind: 'appointment', title: 'Point équipe', enabled: true, at: new Date('2027-01-12T18:00:00').toISOString() };
    expect(visitToday([r], [], NOW)).not.toBeNull();
    expect(visitToday([{ ...r, personal: true }], [], NOW)).toBeNull();
  });
});
