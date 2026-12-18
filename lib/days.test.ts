import { describe, expect, it } from 'vitest';
import type { Check } from './care';
import { cleanDays, closeDay, dayHasSomething, dosesToday, firstTomorrow, glucoseOn, isClosed, isDose, KEEP_CLOSED, KEEP_DOSES, mergeDays, moodOn, reopenDay, withDoses, wrapShown } from './days';
import { DEFAULT_SETTINGS, type Entry } from './diabetes';
import type { Item } from './predict';
import { doneOn, type Reminder, resolveAll } from './reminders';

const local = (s: string) => new Date(s).getTime(); // 'YYYY-MM-DDTHH:mm' parses as local time
const iso = (s: string) => new Date(local(s)).toISOString();
const NOW = local('2026-12-14T20:00');

const basal: Reminder = { id: 'b', kind: 'basal', title: 'Insuline lente', time: '21:00', everyDays: 1, enabled: true };
const pill: Reminder = { id: 'p', kind: 'custom', title: 'Comprimé', time: '08:00', everyDays: 1, enabled: true, itemId: 'i1', uses: 1, preset: 'med:i1:08:00' };
const noon: Reminder = { id: 'n', kind: 'custom', title: 'Sirop', time: '12:00', everyDays: 1, enabled: true, preset: 'med:i2:12:00' };
const morning: Reminder = { id: 'm', kind: 'check', title: 'Glycémie du matin', time: '08:00', everyDays: 1, enabled: true };
const walk: Reminder = { id: 'w', kind: 'custom', title: 'Marcher', time: '18:00', everyDays: 1, enabled: true };
const glucose = (at: string, value: number): Entry => ({ id: at, at: iso(at), kind: 'glucose', value });

describe('the record', () => {
  it('keeps only valid days, sorted, without duplicates', () => {
    expect(cleanDays(null)).toBeNull();
    expect(cleanDays({ closed: 'x' })).toBeNull();
    expect(cleanDays({ closed: ['2026-12-02', 'nope', '2026-12-01', '2026-12-02'] })).toEqual({ closed: ['2026-12-01', '2026-12-02'] });
  });

  it('cleans dose counts: never more taken than planned', () => {
    expect(cleanDays({ closed: [], doses: { '2026-12-01': { planned: 2, taken: 5, onTime: 9 }, bad: { planned: 1 } } })).toEqual({
      closed: [],
      doses: { '2026-12-01': { planned: 2, taken: 2, onTime: 2 } },
    });
  });

  it('closes and reopens a day', () => {
    const d = closeDay(null, '2026-12-14');
    expect(isClosed(d, '2026-12-14')).toBe(true);
    expect(isClosed(closeDay(d, '2026-12-14'), '2026-12-14')).toBe(true);
    expect(closeDay(d, '2026-12-14').closed).toHaveLength(1);
    expect(isClosed(reopenDay(d, '2026-12-14'), '2026-12-14')).toBe(false);
  });

  it(`keeps the last ${KEEP_CLOSED} closed days`, () => {
    let d = null as ReturnType<typeof closeDay> | null;
    const start = new Date(2025, 0, 1, 12);
    for (let i = 0; i < KEEP_CLOSED + 10; i++) {
      const x = new Date(start);
      x.setDate(x.getDate() + i);
      d = closeDay(d, `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`);
    }
    expect(d!.closed).toHaveLength(KEEP_CLOSED);
    expect(d!.closed[0]).toBe('2025-01-11');
  });

  it('writes a dose count only when it changed, and keeps the last ones', () => {
    const d = withDoses(null, '2026-12-14', { planned: 2, taken: 1, onTime: 1 });
    expect(withDoses(d, '2026-12-14', { planned: 2, taken: 1, onTime: 1 })).toBe(d);
    expect(withDoses(d, '2026-12-14', { planned: 2, taken: 2, onTime: 1 }).doses!['2026-12-14'].taken).toBe(2);
    // A day without doses adds nothing.
    expect(withDoses({ closed: [] }, '2026-12-15', { planned: 0, taken: 0, onTime: 0 })).toEqual({ closed: [] });
    let many = d;
    for (let i = 1; i <= KEEP_DOSES + 5; i++) many = withDoses(many, `2027-0${1 + Math.floor(i / 28)}-${String((i % 28) + 1).padStart(2, '0')}`, { planned: 1, taken: 1, onTime: 1 });
    expect(Object.keys(many.doses!)).toHaveLength(KEEP_DOSES);
  });

  it('merges two copies: the account’s closed days, every count, the account’s first', () => {
    const local = { closed: ['2026-12-13'], doses: { '2026-12-13': { planned: 1, taken: 0, onTime: 0 }, '2026-12-12': { planned: 1, taken: 1, onTime: 1 } } };
    const remote = { closed: ['2026-12-14'], doses: { '2026-12-13': { planned: 1, taken: 1, onTime: 1 } } };
    expect(mergeDays(local, remote)).toEqual({
      closed: ['2026-12-14'],
      doses: { '2026-12-12': { planned: 1, taken: 1, onTime: 1 }, '2026-12-13': { planned: 1, taken: 1, onTime: 1 } },
    });
    expect(mergeDays(null, { closed: ['2026-12-14'] })).toEqual({ closed: ['2026-12-14'] });
  });
});

describe('doses', () => {
  it('are medication routines, not checks, the check-in or a walk', () => {
    expect(isDose(basal)).toBe(true);
    expect(isDose(pill)).toBe(true);
    expect(isDose(noon)).toBe(true);
    expect(isDose(morning)).toBe(false);
    expect(isDose(walk)).toBe(false);
    expect(isDose({ ...walk, preset: 'check-in' })).toBe(false);
    expect(isDose({ kind: 'appointment', at: iso('2026-12-14T10:00') })).toBe(false);
  });

  it('counts today’s: noted, on time, open, skipped and still to come', () => {
    const list = [
      { ...pill, ...doneOn(pill, local('2026-12-14T08:20')) },
      // Noted at 16:00 for 12:00: noted, not on time.
      { ...noon, ...doneOn(noon, local('2026-12-14T16:00')) },
      basal,
      morning,
    ];
    expect(dosesToday(resolveAll(list, { now: NOW }), NOW)).toEqual({ planned: 3, taken: 2, onTime: 1, skipped: 0, open: 0, pending: 1 });
    expect(dosesToday(resolveAll(list, { now: local('2026-12-14T22:00') }), local('2026-12-14T22:00'))).toMatchObject({ planned: 3, taken: 2, open: 1, pending: 0 });
  });

  it('counts "not this time" apart, and a basal dose logged in the diabetes log', () => {
    const skipped = { ...noon, later: { day: '2026-12-14' } };
    const dose: Entry = { id: 'd', at: iso('2026-12-14T21:10'), kind: 'insulin', insulin: 'basal', value: 18 };
    const late = local('2026-12-14T22:00');
    expect(dosesToday(resolveAll([skipped, basal], { now: late, entries: [dose] }), late, [dose])).toEqual({ planned: 2, taken: 1, onTime: 1, skipped: 1, open: 0, pending: 0 });
  });

  it('leaves out a dose due another day', () => {
    const everyOther = { ...pill, everyDays: 2, nextDue: '2026-12-13' };
    expect(dosesToday(resolveAll([everyOther], { now: NOW }), NOW).planned).toBe(0);
  });
});

describe('the evening wrap-up', () => {
  it('shows from 19:00 until midnight', () => {
    expect(wrapShown(local('2026-12-14T18:59'))).toBe(false);
    expect(wrapShown(local('2026-12-14T19:00'))).toBe(true);
    expect(wrapShown(local('2026-12-14T23:59'))).toBe(true);
    expect(wrapShown(local('2026-12-15T00:01'))).toBe(false);
  });

  it('or from an earlier evening push, never from a morning one', () => {
    expect(wrapShown(local('2026-12-14T18:30'), '18:15')).toBe(true);
    expect(wrapShown(local('2026-12-14T18:10'), '18:15')).toBe(false);
    expect(wrapShown(local('2026-12-14T19:30'), '21:00')).toBe(true);
    expect(wrapShown(local('2026-12-14T10:00'), '08:00')).toBe(false);
    expect(wrapShown(local('2026-12-14T19:00'), 'nope')).toBe(true);
  });

  it('only for a day with something in it', () => {
    expect(dayHasSomething({ now: NOW, resolved: [] })).toBe(false);
    expect(dayHasSomething({ now: NOW, resolved: resolveAll([basal], { now: NOW }) })).toBe(true);
    expect(dayHasSomething({ now: NOW, resolved: [], entries: [glucose('2026-12-14T09:00', 110)] })).toBe(true);
    expect(dayHasSomething({ now: NOW, resolved: [], entries: [glucose('2026-12-13T09:00', 110)] })).toBe(false);
    const check: Check = { id: 'c', kind: 'check', at: iso('2026-12-14T10:00'), values: { mood: 4 } };
    expect(dayHasSomething({ now: NOW, resolved: [], checks: [check] })).toBe(true);
  });

  it('reads the day’s time in range and mood', () => {
    const s = { ...DEFAULT_SETTINGS, low: 70, high: 180 };
    const entries = [glucose('2026-12-14T08:00', 100), glucose('2026-12-14T12:00', 200), glucose('2026-12-14T16:00', 150), glucose('2026-12-14T19:00', 60), glucose('2026-12-13T19:00', 300)];
    expect(glucoseOn(entries, '2026-12-14', s)).toEqual({ tir: 50, avg: 127.5, count: 4 });
    expect(glucoseOn(entries, '2026-12-12', s)).toBeNull();
    const checks: Check[] = [
      { id: 'a', kind: 'check', at: iso('2026-12-14T09:00'), values: { mood: 2 } },
      { id: 'b', kind: 'check', at: iso('2026-12-14T20:00'), values: { mood: 4, energy: 3 } },
      { id: 'c', kind: 'check', at: iso('2026-12-14T21:00'), values: { energy: 3 } },
    ];
    expect(moodOn(checks, '2026-12-14')).toBe(3);
    expect(moodOn(checks, '2026-12-13')).toBeNull();
  });

  it('finds tomorrow’s first reminder', () => {
    const appt: Reminder = { id: 'a', kind: 'appointment', title: 'Dentiste', at: iso('2026-12-15T07:30'), enabled: true };
    const dated: Reminder = { id: 'd', kind: 'appointment', title: 'Prise de sang', nextDue: '2026-12-15', enabled: true };
    expect(firstTomorrow([basal, pill], NOW)).toEqual({ id: 'p', title: 'Comprimé', at: local('2026-12-15T08:00') });
    expect(firstTomorrow([basal, pill, appt], NOW)?.title).toBe('Dentiste');
    expect(firstTomorrow([dated], NOW)).toEqual({ id: 'd', title: 'Prise de sang', at: null });
    expect(firstTomorrow([{ ...pill, enabled: false }], NOW)).toBeNull();
    // Every other day, not tomorrow.
    expect(firstTomorrow([{ ...pill, everyDays: 2, nextDue: '2026-12-14' }], NOW)).toBeNull();
    const sensor = { id: 'cgm', name: 'Capteur', lastChangedAt: local('2026-12-01T10:00'), changeEveryDays: 14 } as Item;
    expect(firstTomorrow([{ id: 'c', kind: 'change', title: 'Capteur', itemId: 'cgm', enabled: true }], NOW, [sensor])?.at).toBe(local('2026-12-15T10:00'));
  });
});
