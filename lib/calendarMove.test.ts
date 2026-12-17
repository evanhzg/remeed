import { describe, expect, it } from 'vitest';
import { calendar, type CalEvent } from './calendar';
import { moveOf, sameTimeOn } from './calendarMove';
import type { Goal, Step } from './goals';
import type { Reminder } from './reminders';

const now = new Date('2027-01-12T10:00:00').getTime();
const r = (x: Partial<Reminder>): Reminder => ({ id: x.title ?? 'r', kind: 'custom', title: 'r', enabled: true, ...x });
const goal: Goal = { id: 'g', title: 'Semi', accent: 'sage', target: '2027-04-04', chapters: [{ name: 'Semaine 1', due: '2027-01-17' }], createdAt: 0, updatedAt: 0 };
const step: Step = { id: 's', goalId: 'g', title: 'Fractionné', kind: 'check', due: '2027-01-14', createdAt: 0, updatedAt: 0 };
const reminders = [
  r({ title: 'Appeler Marc', at: new Date('2027-01-13T09:00:00').toISOString(), nextDue: '2027-01-13' }),
  r({ title: 'Dentiste', kind: 'appointment', at: new Date('2027-01-20T14:30:00').toISOString(), nextDue: '2027-01-20', everyWeeks: 26 }),
  r({ title: 'Bain', time: '20:00', everyDays: 3, nextDue: '2027-01-11' }),
  r({ title: 'Plantes', nextDue: '2027-01-15', everyDays: 7 }),
];
const data = { reminders, steps: [step], goals: [goal] };
const events = [...calendar({ now, reminders, goals: [goal], steps: [step] }, '2027-01-01', '2027-07-31').values()].flat().sort((a, b) => a.day.localeCompare(b.day));
const find = (title: string, n = 0): CalEvent => events.filter((e) => e.title === title)[n];

describe('moving an event to another day', () => {
  it('keeps the hour of a timed reminder or appointment, and turns it back on', () => {
    const m = moveOf(find('Appeler Marc'), '2027-01-16', data)!;
    expect(m.store).toBe('reminder');
    expect(new Date((m.patch as Reminder).at!).toString()).toContain('Sat Jan 16 2027 09:00');
    expect(m.patch).toMatchObject({ nextDue: '2027-01-16', enabled: true });
    expect(m.undo).toMatchObject({ at: reminders[0].at, nextDue: '2027-01-13' });
    const a = moveOf(find('Dentiste'), '2027-01-22', data)!;
    expect(new Date((a.patch as Reminder).at!).getHours()).toBe(14);
  });

  it('moves the next one of a dated reminder, not a later repeat', () => {
    expect(moveOf(find('Plantes'), '2027-01-16', data)?.patch).toMatchObject({ nextDue: '2027-01-16' });
    expect(find('Plantes', 1).day).toBe('2027-01-22');
    expect(moveOf(find('Plantes', 1), '2027-01-23', data)).toBeUndefined();
  });

  it('leaves routines and the proposed next appointment where they are', () => {
    expect(moveOf(find('Bain'), '2027-01-16', data)).toBeUndefined();
    const proposed: CalEvent = { ...find('Dentiste'), key: 'a:Dentiste:next', day: '2027-07-21', proposed: true };
    expect(moveOf(proposed, '2027-08-01', data)).toBeUndefined();
  });

  it('moves goal steps, chapters and targets', () => {
    expect(moveOf(find('Fractionné'), '2027-01-15', data)).toEqual({ store: 'step', id: 's', patch: { due: '2027-01-15' }, undo: { due: '2027-01-14' } });
    expect(moveOf(find('Semaine 1'), '2027-01-18', data)?.patch).toEqual({ chapters: [{ name: 'Semaine 1', due: '2027-01-18' }] });
    expect(moveOf(find('Semi'), '2027-04-11', data)?.patch).toEqual({ target: '2027-04-11' });
  });

  it('keeps the local hour across a change of summer time', () => {
    expect(new Date(sameTimeOn(new Date('2027-03-20T09:00:00').toISOString(), '2027-04-02')).getHours()).toBe(9);
  });
});
