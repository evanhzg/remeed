process.env.TZ = 'Europe/Paris';

import { describe, expect, it } from 'vitest';
import { doneOn, hasAt, isRoutine, needsAttention, nextAppointment, type Reminder, resolve, toIcs, resolveAll } from './reminders';

const local = (s: string) => new Date(s).getTime();
const NOW = local('2026-12-14T18:00');
const appt = (p: Partial<Reminder> = {}): Reminder => ({
  id: 'a', kind: 'appointment', title: 'Psychiatre', practitioner: 'Dr X', at: new Date(local('2026-12-15T14:30')).toISOString(), enabled: true, ...p,
});

describe('timed appointments', () => {
  it('is not a routine even with a time', () => {
    expect(isRoutine({ ...appt(), time: '14:30' })).toBe(false);
    expect(hasAt(appt())).toBe(true);
    expect(hasAt({ kind: 'basal', at: appt().at })).toBe(false);
  });

  it('is soon tomorrow, today the day itself, later after', () => {
    expect(resolve(appt(), { now: NOW }).state).toBe('soon');
    expect(resolve(appt(), { now: local('2026-12-15T09:00') }).state).toBe('today');
    expect(resolve(appt(), { now: local('2026-12-10T09:00') }).state).toBe('later');
  });

  it('stays today until an hour after it began, then is done by itself', () => {
    expect(resolve(appt(), { now: local('2026-12-15T15:20') }).state).toBe('today');
    expect(resolve(appt(), { now: local('2026-12-15T15:31') }).state).toBe('done');
  });

  it('proposes the next one when it repeats, without inventing it', () => {
    const r = appt({ everyWeeks: 4 });
    const res = resolve(r, { now: local('2026-12-15T16:00') });
    expect(res.state).toBe('overdue');
    expect(res.next).toBe(local('2027-01-12T14:30'));
    expect(r.at).toBe(appt().at);
  });

  it('keeps the wall-clock time across the DST change', () => {
    const r = appt({ at: new Date(local('2027-03-20T14:30')).toISOString(), everyWeeks: 2 });
    expect(nextAppointment(r, local('2027-03-21T00:00'))).toBe(local('2027-04-03T14:30'));
  });

  it('marking done moves a repeating one on, ends a one-off', () => {
    expect(doneOn(appt({ everyWeeks: 4 }), local('2026-12-15T16:00')).at).toBe(new Date(local('2027-01-12T14:30')).toISOString());
    expect(doneOn(appt(), NOW)).toMatchObject({ enabled: false });
  });

  it('shows on the Today card the day before and the day of', () => {
    expect(needsAttention(resolve(appt(), { now: NOW }))).toBe(true);
    expect(needsAttention(resolve(appt(), { now: local('2026-12-10T09:00') }))).toBe(false);
  });

  it('sorts with the others', () => {
    const list = resolveAll([appt({ id: 'z', at: new Date(local('2026-12-20T10:00')).toISOString() }), appt()], { now: NOW });
    expect(list.map((r) => r.id)).toEqual(['a', 'z']);
  });
});

describe('ics', () => {
  const ics = (r: Reminder, now = NOW) => toIcs([resolve(r, { now })], { now });

  it('writes a timed event with location, description and two alarms', () => {
    const out = ics(appt({ durationMin: 45, place: '12 rue X, Paris', notes: 'Ordonnance' }));
    expect(out).toContain('DTSTART:20261215T143000');
    expect(out).toContain('DURATION:PT45M');
    expect(out).toContain('LOCATION:12 rue X\\, Paris');
    expect(out).toContain('DESCRIPTION:Dr X\\nOrdonnance');
    expect(out).toContain('TRIGGER:-P1D');
    expect(out).toContain('TRIGGER:-PT2H');
    expect(out).not.toContain('RRULE');
  });

  it('defaults to 30 minutes and skips past ones', () => {
    expect(ics(appt())).toContain('DURATION:PT30M');
    expect(ics(appt(), local('2026-12-16T09:00'))).not.toContain('VEVENT');
  });
});
