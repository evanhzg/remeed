// Doses that do not vanish: the testers' cases, on the pure functions.
import { afterEach, describe, expect, it } from 'vitest';
import { countedSince, findUseOnDay, planDone, todaysIntakes } from './consume';
import { movedDoseDay } from './diabetes';
import type { Entry } from './diabetes';
import { openRing, waiting } from './insist';
import { reconcileIntakes } from './intakes';
import { intakeReminders } from './itemTypes';
import { missedRing, type Reminder, resolve, resolveAll, toIcs, withMissed, zoneChange } from './reminders';

const at = (s: string) => new Date(s).getTime();
const iso = (s: string) => new Date(s).toISOString();
const daily: Reminder = { id: 'd', kind: 'custom', title: 'Antibiotique', time: '23:00', everyDays: 1, enabled: true, since: iso('2026-12-01T10:00') };
const done = (r: Reminder, when: number, now = when): Reminder => ({ ...r, ...planDone(r, when, now).patch });
const rows = (r: Reminder, now: number, entries: Entry[] = []) => withMissed(resolveAll([r], { now, entries }), { now, entries });
const zone = process.env.TZ;
afterEach(() => {
  process.env.TZ = zone;
});

describe('a ring stays answerable while it shows late', () => {
  it('more than four hours later: still open, no longer ringing', () => {
    const r = { ...daily, time: '09:00' };
    const now = at('2026-12-24T14:00');
    expect(openRing(r, now)).toEqual({ at: at('2026-12-24T09:00'), day: '2026-12-24' });
    expect(waiting(r, now)).toBeNull();
  });
  it('"later" on an old ring rings again', () => {
    const r: Reminder = { ...daily, time: '09:00', later: { day: '2026-12-24', until: iso('2026-12-24T14:10') } };
    expect(waiting(r, at('2026-12-24T14:11'))?.day).toBe('2026-12-24');
  });
});

describe('a missed dose outlives midnight', () => {
  const yesterdayDone = done(daily, at('2026-12-23T23:05'));

  it('shows late next to tonight’s, which is not ticked by answering it', () => {
    const now = at('2026-12-25T00:10');
    const list = rows(yesterdayDone, now);
    expect(list.map((r) => [r.state, r.missed ?? null, !!r.behind])).toEqual([
      ['overdue', at('2026-12-24T23:00'), false],
      ['today', null, true],
    ]);
    const after = done(yesterdayDone, at('2026-12-24T23:00'), now);
    expect(rows(after, now).map((r) => r.state)).toEqual(['today']);
    // And tonight's is still asked at its time.
    expect(resolve(after, { now: at('2026-12-25T23:01') }).state).toBe('overdue');
  });

  it('tonight’s ticked early leaves last night’s unanswered', () => {
    const now = at('2026-12-25T00:10');
    const early = done(yesterdayDone, now);
    expect(missedRing(early, { now })).toBe(at('2026-12-24T23:00'));
    // Catching it up then doesn't take tonight's tick back.
    expect(resolve(done(early, at('2026-12-24T23:00'), now), { now }).state).toBe('done');
  });

  it('a 14-day injection is still late the next day, until the next one is due', () => {
    const shot: Reminder = { ...daily, time: '20:00', everyDays: 14, nextDue: '2026-12-29' };
    expect(missedRing(shot, { now: at('2026-12-30T09:00') })).toBe(at('2026-12-29T20:00'));
    expect(missedRing(shot, { now: at('2027-01-05T09:00') })).toBe(at('2026-12-29T20:00'));
    expect(missedRing(shot, { now: at('2027-01-12T20:00') })).toBeNull();
  });

  it('is gone once today’s is due, and once set aside', () => {
    expect(missedRing(yesterdayDone, { now: at('2026-12-25T23:00') })).toBeNull();
    expect(missedRing({ ...yesterdayDone, later: { day: '2026-12-24' } }, { now: at('2026-12-25T09:00') })).toBeNull();
  });

  it('nothing from before the reminder rang this way, and nothing for a glucose check', () => {
    const now = at('2026-12-25T09:00');
    expect(missedRing({ ...daily, since: iso('2026-12-25T08:00') }, { now })).toBeNull();
    expect(missedRing({ ...daily, kind: 'check' }, { now })).toBeNull();
    // Saved before `since`, and never ticked: nothing says it was there yesterday.
    expect(missedRing({ ...daily, since: undefined }, { now })).toBeNull();
  });

  it('a late dose logged for last night covers it, not tonight’s', () => {
    const basal: Reminder = { ...daily, id: 'b', kind: 'basal' };
    const now = at('2026-12-25T09:00');
    const late: Entry = { id: 'e', kind: 'insulin', insulin: 'basal', value: 20, at: iso('2026-12-25T09:00'), day: '2026-12-24' };
    expect(missedRing(basal, { now })).toBe(at('2026-12-24T23:00'));
    expect(missedRing(basal, { now, entries: [late] })).toBeNull();
    expect(resolve(basal, { now, entries: [late] }).state).toBe('today');
  });

  it('is not exported twice to the calendar', () => {
    const now = at('2026-12-25T09:00');
    expect(toIcs(rows(yesterdayDone, now), { now }).match(/BEGIN:VEVENT/g)).toHaveLength(1);
  });
});

describe('travel', () => {
  const basal: Reminder = { ...daily, time: '22:00' };

  it('a dose ticked before flying east is not the next evening’s', () => {
    process.env.TZ = 'Europe/Paris';
    const taken = done(basal, at('2026-12-24T22:05'));
    const dose: Entry = { id: 'e', kind: 'insulin', insulin: 'basal', value: 20, at: iso('2026-12-24T22:05'), day: '2026-12-24', off: -60 };
    process.env.TZ = 'Asia/Tokyo';
    const now = at('2026-12-25T06:30');
    expect(resolve(taken, { now }).state).toBe('today');
    expect(resolve({ ...basal, kind: 'basal' }, { now, entries: [dose] }).state).toBe('today');
    // 25 minutes of real time have passed, whatever the two clocks say.
    expect(zoneChange(taken, now)).toEqual({ hours: 0 });
    expect(zoneChange({ ...basal, kind: 'basal' }, at('2026-12-25T15:00'), [dose])).toEqual({ hours: 9 });
  });

  it('says nothing at home, winter or summer', () => {
    process.env.TZ = 'Europe/Paris';
    // Ticked the evening before the clocks change.
    expect(zoneChange(done(basal, at('2027-03-27T22:00')), at('2027-03-28T21:00'))).toBeNull();
  });
});

describe('review round 1', () => {
  it('F-1: an undo by an older version, which only clears lastDone, leaves the dose to take', () => {
    const r = { ...daily, time: '08:00' };
    const now = at('2026-12-24T09:00');
    const ticked = done(r, now);
    const undone: Reminder = { ...ticked, lastDone: undefined };
    expect(resolve(undone, { now }).state).toBe('overdue');
    expect(waiting(undone, now)?.day).toBe('2026-12-24');
    // And a later tick doesn't bring the undone answer back.
    expect(done(undone, at('2026-12-25T08:00')).answers?.map((a) => a.day)).toEqual(['2026-12-25']);
  });

  it('F-3: after a late tick, the time-zone line gives no hours', () => {
    process.env.TZ = 'Europe/Paris';
    const late = done({ ...daily, time: '23:00' }, at('2026-12-23T23:00'), at('2026-12-24T10:00'));
    process.env.TZ = 'Asia/Tokyo';
    expect(zoneChange(late, at('2026-12-24T19:00'))).toEqual({ hours: null });
  });

  it('F-4: a late dose moved in the log stays the night’s it was for', () => {
    const late = { at: iso('2026-12-25T09:00'), day: '2026-12-24' };
    expect(movedDoseDay(late, iso('2026-12-25T07:00'))).toBe('2026-12-24');
    expect(movedDoseDay(late, iso('2026-12-23T22:00'))).toBe('2026-12-23');
    expect(movedDoseDay({ at: iso('2026-12-24T22:00'), day: '2026-12-24' }, iso('2026-12-25T07:00'))).toBe('2026-12-25');
  });

  it('F-5: a time moved after the tick still finds the dose taken that day', () => {
    const r: Reminder = { ...daily, time: '09:00', itemId: 'i', uses: 1 };
    const moves = [{ id: 'm', itemId: 'i', delta: -1, reason: 'use' as const, at: at('2026-12-24T08:00'), reminderId: 'd', occurrence: '2026-12-24 08:00' }];
    expect(todaysIntakes([r], moves, 'i', at('2026-12-24T10:00'))[0].state).toBe('taken');
    expect(findUseOnDay(moves, 'd', '2026-12-24')?.id).toBe('m');
  });

  it('F-7: a count made since the ring already has that dose', () => {
    const count = [{ id: 'c', itemId: 'i', delta: -3, reason: 'correct' as const, at: at('2026-12-24T07:00') }];
    expect(countedSince(count, 'i', at('2026-12-23T23:00'))).toBe(true);
    expect(countedSince(count, 'i', at('2026-12-24T08:00'))).toBe(false);
  });
});

describe('saving a medicine keeps the reminder’s own schedule', () => {
  const item = { id: 'i', createdAt: at('2026-12-01T10:00') };
  const shot = { name: 'Injection', unit: 'pen', details: { dose: 1, doseUnit: 'pen', times: ['20:00'], everyDays: 14 } };
  const now = at('2026-12-24T12:00');
  const r: Reminder = { id: 'r', kind: 'custom', title: 'Injection · 1 pen', time: '20:00', everyDays: 14, nextDue: '2027-01-20', enabled: true, preset: 'med:i:20:00', itemId: 'i', uses: 1, since: iso('2026-12-01T10:00') };

  it('F-2, F-6: a new time keeps the next day and what is unanswered', () => {
    const c = reconcileIntakes(item, shot, { ...shot, details: { ...shot.details, times: ['21:00'] } }, [r], now);
    expect(c.update).toEqual([{ id: 'r', patch: { preset: 'med:i:21:00', time: '21:00', since: r.since } }]);
  });

  it('F-2: an interval and a quantity set on the reminder survive an unrelated save', () => {
    const med = { ...shot, details: { dose: 1, doseUnit: 'pen', times: ['20:00'] } };
    const own = { ...r, everyDays: 2, uses: 3 };
    expect(reconcileIntakes(item, med, med, [own], now).update).toEqual([]);
  });

  it('a new interval does change the next day', () => {
    const c = reconcileIntakes(item, shot, { ...shot, details: { ...shot.details, everyDays: 7 } }, [r], now);
    expect(c.update[0].patch).toMatchObject({ everyDays: 7 });
    expect(c.update[0].patch.nextDue).toBeDefined();
  });
});

describe('intake reminders follow the medicine', () => {
  const item = { id: 'i', createdAt: at('2026-12-01T10:00') };
  const before = { name: 'Lamotrigine', unit: 'tablet', details: { dose: 1, doseUnit: 'tablet', times: ['08:00', '20:00'] } };
  const after = { ...before, details: { ...before.details, dose: 2, times: ['09:00', '20:00'] } };
  const now = at('2026-12-24T12:00');
  const made: Reminder[] = intakeReminders({ id: 'i', name: before.name, unit: 'tablet' }, before.details, [], now, item.createdAt).map((r, n) => ({ ...r, id: `r${n}`, insist: n === 0 }));
  const apply = (list: Reminder[]) => {
    const c = reconcileIntakes(item, before, after, list, now);
    return [...list.filter((r) => !c.remove.includes(r.id)).map((r) => ({ ...r, ...c.update.find((u) => u.id === r.id)?.patch })), ...c.add.map((r, n) => ({ ...r, id: `a${n}` }))];
  };

  it('two reminders, both with the new dose; the moved one keeps its follow-ups', () => {
    const out = apply(made).sort((a, b) => a.time!.localeCompare(b.time!));
    expect(out.map((r) => [r.id, r.time, r.title, r.uses, r.preset])).toEqual([
      ['r0', '09:00', 'Lamotrigine · 2 tablet', 2, 'med:i:09:00'],
      ['r1', '20:00', 'Lamotrigine · 2 tablet', 2, 'med:i:20:00'],
    ]);
    expect(out[0].insist).toBe(true);
  });

  it('cleans up the three left by the old behaviour, and keeps a title written by hand', () => {
    const stale: Reminder[] = [...made, { ...made[0], id: 'x', time: '09:00', preset: 'med:i:09:00', title: 'Matin' }];
    const out = apply(stale).sort((a, b) => a.time!.localeCompare(b.time!));
    expect(out.map((r) => [r.id, r.title])).toEqual([
      ['x', 'Matin'],
      ['r1', 'Lamotrigine · 2 tablet'],
    ]);
  });

  it('makes none unasked', () => {
    expect(reconcileIntakes(item, before, after, [], now)).toEqual({ remove: [], update: [], add: [] });
  });
});
