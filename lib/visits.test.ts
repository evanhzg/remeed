import { describe, expect, it } from 'vitest';
import type { Reminder } from './reminders';
import { before, cleanVisits, leftOver, type Visit, visitFor, visitToday } from './visits';

const now = new Date('2027-01-12T10:00:00').getTime();
const iso = (s: string) => new Date(s).toISOString();
const appt = (at?: string, o: Partial<Reminder> = {}): Reminder => ({ id: 'r', kind: 'appointment', title: 'Diabétologue', enabled: true, ...(at ? { at: iso(at) } : {}), ...o });
const visit = (id: string, at?: string, o: Partial<Visit> = {}): Visit => ({ id, reminderId: 'r', title: 'Diabétologue', ask: [], ...(at ? { at: iso(at) } : {}), ...o });
const q = (text: string, done?: boolean) => ({ id: text, text, ...(done ? { done } : {}) });

describe('the visit of an appointment', () => {
  it('a first one is new, with the appointment’s words', () => {
    expect(visitFor([], appt('2027-01-20T09:00', { practitioner: 'Dr Exemple' }), now, 'n')).toEqual({ id: 'n', reminderId: 'r', title: 'Diabétologue', who: 'Dr Exemple', at: iso('2027-01-20T09:00'), ask: [] });
  });
  it('moved before it took place: the questions follow', () => {
    const v = visitFor([visit('a', '2027-01-20T09:00', { ask: [q('x')] })], appt('2027-02-03T09:00'), now, 'n');
    expect(v).toMatchObject({ id: 'a', at: iso('2027-02-03T09:00'), ask: [q('x')] });
  });
  it('a date given later: the same visit', () => expect(visitFor([visit('a')], appt('2027-02-03T09:00'), now, 'n').id).toBe('a'));
  it('past and not planned again: still that one, to note what was said', () => expect(visitFor([visit('a', '2027-01-11T09:00')], appt('2027-01-11T09:00'), now, 'n').id).toBe('a'));
  it('planned again after it took place: a new one, the old one is kept', () => {
    const list = [visit('a', '2027-01-11T09:00', { ask: [q('x', true), q('y')], after: 'ok' })];
    const v = visitFor(list, appt('2027-04-11T09:00'), now, 'n');
    expect(v).toMatchObject({ id: 'n', ask: [] });
    expect(v.after).toBeUndefined();
    expect(before(list, v).map((x) => x.id)).toEqual(['a']);
    expect(leftOver(list, v).map((x) => x.text)).toEqual(['y']);
    expect(leftOver(list, { ...v, ask: [q('y')] })).toEqual([]);
  });
});

describe('Today', () => {
  it('today or tomorrow, not later', () => {
    expect(visitToday([appt('2027-01-13T18:00')], [], now)?.state).toBe('soon');
    expect(visitToday([appt('2027-01-14T08:00')], [], now)).toBeNull();
    expect(visitToday([appt('2027-01-12T09:45')], [], now)?.state).toBe('soon'); // 15 minutes ago, of 30
  });
  it('asks afterwards, for two days, until something is noted', () => {
    const r = appt('2027-01-11T09:00');
    expect(visitToday([r], [], now)?.state).toBe('past');
    expect(visitToday([r], [visit('a', '2027-01-11T09:00', { after: 'ok' })], now)).toBeNull();
    expect(visitToday([r], [visit('a', '2027-01-11T09:00', { quiet: true })], now)).toBeNull();
    expect(visitToday([appt('2027-01-09T09:00')], [], now)).toBeNull();
  });
  it('only appointments that are on', () => {
    expect(visitToday([appt('2027-01-12T18:00', { enabled: false }), appt('2027-01-12T18:00', { kind: 'custom' }), appt()], [], now)).toBeNull();
  });
});

it('the synced record keeps good lines, drops broken ones', () => {
  expect(cleanVisits({})).toBeNull();
  const good = visit('a', '2027-01-11T09:00', { ask: [q('x', true)], after: 'ok', who: 'Dr Exemple' });
  expect(cleanVisits({ visits: [null, { id: 'z' }, good, good, { ...visit('b'), at: 'x', ask: [null, { id: 'k' }, q('y')] }] })).toEqual([good, visit('b', undefined, { ask: [q('y')] })]);
});
