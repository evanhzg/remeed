import { describe, expect, it } from 'vitest';
import type { Entry } from './diabetes';
import { DAY_MS, type Item } from './predict';
import { addDays, doneOn, exportable, fold, icsEscape, needsAttention, nextRoutine, type Reminder, resolve, resolveAll, toIcs, typeTime } from './reminders';

const local = (s: string) => new Date(s).getTime(); // 'YYYY-MM-DDTHH:mm' parses as local time
const NOW = local('2026-12-14T18:00');
const basal: Reminder = { id: 'b', kind: 'basal', title: 'Insuline lente', time: '21:00', everyDays: 1, enabled: true };
const entry = (p: Partial<Entry>): Entry => ({ id: 'e', at: new Date(NOW).toISOString(), kind: 'glucose', value: 120, ...p }) as Entry;

describe('routines', () => {
  it('is due today before its time, overdue after', () => {
    expect(resolve(basal, { now: NOW }).state).toBe('today');
    expect(resolve(basal, { now: local('2026-12-14T21:30') }).state).toBe('overdue');
  });

  it('is done automatically when basal insulin was logged today', () => {
    const e = entry({ kind: 'insulin', insulin: 'basal', value: 20, at: new Date(local('2026-12-14T08:00')).toISOString() });
    expect(resolve(basal, { now: NOW, entries: [e] }).state).toBe('done');
    const rapid = { ...e, insulin: 'rapid' as const };
    expect(resolve(basal, { now: NOW, entries: [rapid] }).state).toBe('today');
  });

  it('is done when marked done today, not when marked yesterday', () => {
    const today = { ...basal, ...doneOn(basal, local('2026-12-14T09:00')) };
    expect(resolve(today, { now: NOW }).state).toBe('done');
    const yday = { ...basal, ...doneOn(basal, local('2026-12-13T21:05')) };
    expect(resolve(yday, { now: NOW }).state).toBe('today');
  });

  it('a glucose check is done by a reading from an hour before its time', () => {
    const check: Reminder = { id: 'c', kind: 'check', title: 'Matin', time: '08:00', enabled: true };
    const later = local('2026-12-14T10:00');
    expect(resolve(check, { now: later }).state).toBe('overdue');
    const e = entry({ at: new Date(local('2026-12-14T07:15')).toISOString() });
    expect(resolve(check, { now: later, entries: [e] }).state).toBe('done');
    const tooEarly = entry({ at: new Date(local('2026-12-14T06:30')).toISOString() });
    expect(resolve(check, { now: later, entries: [tooEarly] }).state).toBe('overdue');
  });

  it('follows an every-N-days cycle from its anchor', () => {
    const r: Reminder = { ...basal, everyDays: 3, nextDue: '2026-12-10' };
    expect(new Date(nextRoutine(r, NOW)!).getDate()).toBe(16);
    expect(resolve(r, { now: NOW })).toMatchObject({ state: 'later', days: 2 });
    expect(new Date(nextRoutine(r, local('2026-12-13T23:00'))!).getDate()).toBe(13);
  });
});

describe('dated reminders', () => {
  const appt: Reminder = { id: 'a', kind: 'appointment', title: 'Diabétologue', everyDays: 91, enabled: true };

  it('is unscheduled until a last date is known', () => {
    expect(resolve(appt, { now: NOW }).state).toBe('unscheduled');
  });

  it('computes the next date from "done on"', () => {
    const patch = doneOn(appt, local('2026-09-01T10:00'));
    expect(patch.nextDue).toBe('2026-12-01');
    expect(resolve({ ...appt, ...patch }, { now: NOW })).toMatchObject({ state: 'overdue', days: -13 });
  });

  it('classifies today, tomorrow and later', () => {
    expect(resolve({ ...appt, nextDue: '2026-12-14' }, { now: NOW }).state).toBe('today');
    expect(resolve({ ...appt, nextDue: '2026-12-15' }, { now: NOW }).state).toBe('soon');
    expect(resolve({ ...appt, nextDue: '2026-12-20' }, { now: NOW })).toMatchObject({ state: 'later', days: 6 });
  });

  it('a one-off reminder turns off once done', () => {
    expect(doneOn({ ...appt, everyDays: undefined }, NOW)).toMatchObject({ enabled: false });
  });

  it('adds days across DST', () => {
    expect(addDays('2026-03-28', 2)).toBe('2026-03-30');
    expect(addDays('2026-10-24', 7)).toBe('2026-10-31');
  });
});

describe('changes from stock', () => {
  const sensor: Item = {
    id: 'cgm', name: 'CGM sensor', icon: 'pulse', unit: 'pcs', qty: 4, minQty: 1, leadDays: 7, createdAt: 0,
    changeEveryDays: 14, lastChangedAt: local('2026-12-01T19:00'),
  };
  const r: Reminder = { id: 'ch', kind: 'change', title: '', itemId: 'cgm', enabled: true };

  it('reads the cycle from the item', () => {
    const res = resolve(r, { now: NOW, items: [sensor] });
    expect(res).toMatchObject({ state: 'soon', days: 1, everyDays: 14, title: 'CGM sensor' });
    expect(needsAttention(res)).toBe(true);
    expect(resolve(r, { now: local('2026-12-15T19:30'), items: [sensor] }).state).toBe('overdue');
  });

  it('follows the item when it is changed', () => {
    const changed = { ...sensor, lastChangedAt: NOW };
    expect(resolve(r, { now: NOW, items: [changed] }).days).toBe(14);
  });

  it('is unscheduled when the item is gone', () => {
    expect(resolve(r, { now: NOW, items: [] }).state).toBe('unscheduled');
  });
});

it('resolveAll drops disabled reminders and sorts by urgency', () => {
  const list: Reminder[] = [
    { id: '1', kind: 'appointment', title: 'Later', nextDue: '2027-01-10', everyDays: 365, enabled: true },
    { id: '2', kind: 'appointment', title: 'Off', nextDue: '2026-12-01', enabled: false },
    { ...basal, id: '3', time: '17:00' },
  ];
  expect(resolveAll(list, { now: NOW }).map((r) => r.id)).toEqual(['3', '1']);
});

describe('ics', () => {
  it('escapes text', () => {
    expect(icsEscape('a;b,c\\d\ne')).toBe('a\\;b\\,c\\\\d\\ne');
  });

  it('folds long lines at 75 octets without splitting characters', () => {
    const line = `SUMMARY:${'é'.repeat(60)}`;
    const parts = fold(line).split('\r\n');
    const enc = new TextEncoder();
    expect(parts.length).toBeGreaterThan(1);
    for (const p of parts) expect(enc.encode(p).length).toBeLessThanOrEqual(75);
    expect(parts.slice(1).every((p) => p.startsWith(' '))).toBe(true);
    expect(parts.map((p, i) => (i ? p.slice(1) : p)).join('')).toBe(line);
  });

  it('writes a valid calendar with recurring events and alarms', () => {
    const list = resolveAll(
      [
        basal,
        { id: 'a', kind: 'appointment', title: 'Ophtalmo, fond d’œil', nextDue: '2027-03-02', everyDays: 365, enabled: true },
        { id: 'u', kind: 'appointment', title: 'Unscheduled', everyDays: 91, enabled: true },
      ],
      { now: NOW },
    );
    const ics = toIcs(list, { now: NOW, note: 'Rappel, pas un avis médical.' });
    expect(ics.startsWith('BEGIN:VCALENDAR\r\nVERSION:2.0\r\n')).toBe(true);
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
    expect(ics.split('\r\n').every((l) => !l.includes('\n'))).toBe(true);
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(2);
    expect(ics).toContain('UID:b@remeed');
    expect(ics).toContain('DTSTART:20261214T210000');
    expect(ics).toContain('RRULE:FREQ=DAILY;INTERVAL=1');
    expect(ics).toContain('DTSTART;VALUE=DATE:20270302\r\nDTEND;VALUE=DATE:20270303');
    expect(ics).toContain('RRULE:FREQ=YEARLY;INTERVAL=1');
    expect(ics).toContain('SUMMARY:Ophtalmo\\, fond d’œil');
    expect(ics).toContain('TRIGGER:PT9H');
    expect(ics).toMatch(/DTSTAMP:\d{8}T\d{6}Z/);
    expect(ics.match(/BEGIN:VALARM/g)).toHaveLength(2);
    expect(ics.match(/END:VALARM/g)).toHaveLength(2);
  });

  it('starts a routine already done today on the next day', () => {
    const done = resolve({ ...basal, lastDone: new Date(NOW).toISOString() }, { now: NOW });
    expect(done.state).toBe('done');
    expect(toIcs([done], { now: NOW })).toContain('DTSTART:20261215T210000');
  });

  it('keeps a stale cycle anchored to the future', () => {
    expect(nextRoutine({ ...basal, nextDue: '2026-01-01' }, NOW)! - NOW).toBeLessThan(DAY_MS);
  });
});

describe('belongsTo', () => {
  it('ties change and intake reminders to their item only', async () => {
    const { belongsTo } = await import('./reminders');
    expect(belongsTo({ kind: 'change', itemId: 'i1' }, 'i1')).toBe(true);
    expect(belongsTo({ kind: 'custom', preset: 'med:i1:08:00' }, 'i1')).toBe(true);
    expect(belongsTo({ kind: 'custom', preset: 'med:i10:08:00' }, 'i1')).toBe(false);
    expect(belongsTo({ kind: 'basal' }, 'i1')).toBe(false);
  });
});

describe('a reminder once, at a set moment', () => {
  const call: Reminder = { id: 'call', kind: 'custom', title: 'Appeler Marc', at: new Date('2027-01-15T09:00:00').toISOString(), enabled: true };
  const at = (s: string) => new Date(s).getTime();
  it('is coming, then late until it is done, never done by itself', () => {
    expect(resolve(call, { now: at('2027-01-14T10:00:00') }).state).toBe('soon');
    expect(resolve(call, { now: at('2027-01-15T08:00:00') }).state).toBe('today');
    expect(resolve(call, { now: at('2027-01-17T08:00:00') }).state).toBe('overdue');
    expect(resolve({ ...call, lastDone: new Date('2027-01-15T09:20:00').toISOString() }, { now: at('2027-01-17T08:00:00') }).state).toBe('done');
    expect(resolve({ ...call, lastDone: new Date('2027-01-10T09:20:00').toISOString() }, { now: at('2027-01-17T08:00:00') }).state).toBe('overdue');
    expect(doneOn(call, at('2027-01-15T09:30:00'))).toEqual({ lastDone: new Date('2027-01-15T09:30:00').toISOString() });
  });
  it('an appointment is still over an hour after it began', () => {
    expect(resolve({ ...call, kind: 'appointment' }, { now: at('2027-01-15T10:30:00') }).state).toBe('done');
  });
});

describe('typing a time', () => {
  const typed = (keys: string) => [...keys].reduce((v, k) => typeTime(v + k, v), '');
  it('digits only, the colon comes by itself', () => {
    expect(typed('0930')).toBe('09:30');
    expect(typed('930')).toBe('09:30');
    expect(typed('2145')).toBe('21:45');
    expect(typed('1')).toBe('1');
    expect(typed('12')).toBe('12:');
    expect(typeTime('21:00')).toBe('21:00');
    expect(typeTime('9h30')).toBe('09:30');
    expect(typed('2:30')).toBe('02:30');
  });
  it('never drops or moves what was typed (B7-15)', () => {
    expect(typed('25:99')).toBe('25:99');
    expect(typed('27')).toBe('27');
    expect(typed('1290')).toBe('12:90');
    expect(typed('8:30 PM')).toBe('08:30 PM');
    expect(typed('8pm')).toBe('08:pm');
    expect(typeTime('8:30 PM')).toBe('8:30 PM');
  });
  it('reads "130pm" and "9.30" typed key by key', () => {
    expect(typed('130pm')).toBe('01:30pm');
    expect(typed('230pm')).toBe('02:30pm');
    expect(typed('9.30')).toBe('09:30');
    expect(typed('115pm')).toBe('01:15pm');
    expect(typed('100am')).toBe('01:00am');
    expect(typed('12:3p')).toBe('01:23p');
    expect(typeTime('130pm')).toBe('01:30pm');
    expect(typeTime('930 PM')).toBe('09:30 PM');
    // Four digits and a plain am/pm time are left alone.
    expect(typed('1230pm')).toBe('12:30pm');
    expect(typed('12pm')).toBe('12:pm');
  });
  it('deleting never moves a digit', () => {
    expect(typeTime('13:0 pm', '13:00 pm')).toBe('13:0 pm');
  });
  it('deleting never brings the colon back', () => {
    expect(typeTime('12', '12:')).toBe('12');
    expect(typeTime('12:', '12:3')).toBe('12:');
  });
});

describe('what the calendar can take', () => {
  it('leaves out what has no day, and a one-off visit already gone', () => {
    const now = Date.parse('2027-01-12T09:00:00Z');
    const list = resolveAll(
      [
        { id: 'undated', kind: 'appointment', title: 'Dentiste', enabled: true },
        { id: 'past', kind: 'appointment', title: 'Fait', enabled: true, at: '2027-01-10T09:00:00Z' },
        { id: 'next', kind: 'appointment', title: 'Demain', enabled: true, at: '2027-01-13T09:00:00Z' },
      ],
      { items: [], entries: [], now },
    );
    expect(exportable(list).map((r) => r.id)).toEqual(['next']);
  });
});
