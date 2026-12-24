// A phone in Paris: the plan is made and read on the phone's own clock.
process.env.TZ = 'Europe/Paris';

import { describe, expect, it } from 'vitest';
import type { Entry } from './diabetes';
import type { Item } from './predict';
import { MAX_RINGS, type PhoneInput, planPhone } from './phonePlan';
import { doneOn, type Reminder } from './reminders';

const at = (local: string) => new Date(local).getTime();
const NOW = at('2026-12-15T12:00:00');
const plan = (p: Partial<PhoneInput>, rung: string[] = []) =>
  planPhone({ now: NOW, lang: 'fr', reminders: [], entries: [], items: [], days: null, dayPush: { evening: false, time: '21:00', weekly: false }, prescriptions: null, ...p }, new Set(rung));
const when = (list: { at: number }[]) => list.map((x) => new Date(x.at).toLocaleString('sv-SE', { timeZone: 'Europe/Paris' }).slice(0, 16));
const pill: Reminder = { id: 'p', kind: 'custom', title: 'Comprimé', time: '20:00', everyDays: 1, enabled: true };

describe('what the phone rings', () => {
  it('rings a daily reminder at its time, for two weeks, and says so on the last one', () => {
    const list = plan({ reminders: [pill] });
    expect(list).toHaveLength(14);
    expect(when(list).slice(0, 2)).toEqual(['2026-12-15 20:00', '2026-12-16 20:00']);
    expect(list[0]).toMatchObject({ key: 'p:2026-12-15', title: 'Comprimé', body: '20:00', url: '/', firm: false });
    expect(list[13].body).toMatch(/^Ouvrez remeed/);
  });

  it('keeps 8:00 at 8:00 when the clocks change', () => {
    const list = plan({ now: at('2027-03-26T12:00:00'), reminders: [{ ...pill, time: '08:00' }] });
    expect(when(list).slice(0, 3)).toEqual(['2027-03-27 08:00', '2027-03-28 08:00', '2027-03-29 08:00']);
  });

  it('leaves out today once done, and nothing at all once off', () => {
    expect(when(plan({ reminders: [{ ...pill, ...doneOn(pill, NOW) }] }))[0]).toBe('2026-12-16 20:00');
    expect(plan({ reminders: [{ ...pill, enabled: false }] })).toEqual([]);
  });

  it('a new time replaces the old one', () => {
    expect(when(plan({ reminders: [{ ...pill, time: '12:02' }] }))[0]).toBe('2026-12-15 12:02');
  });

  it('rings again until done when it insists, past midnight too', () => {
    const late = { ...pill, time: '23:30', insist: true };
    expect(when(plan({ reminders: [late] })).slice(0, 4)).toEqual(['2026-12-15 23:30', '2026-12-15 23:45', '2026-12-16 00:00', '2026-12-16 00:30']);
    // Opened at 23:40: the first has rung, the others are still to come.
    const after = plan({ now: at('2026-12-15T23:40:00'), reminders: [late] }, ['p:2026-12-15']);
    expect(when(after)[0]).toBe('2026-12-15 23:45');
    expect(after[0].firm).toBe(true);
    // And opened just after midnight.
    expect(when(plan({ now: at('2026-12-16T00:10:00'), reminders: [late] }))[0]).toBe('2026-12-16 00:30');
  });

  it('"later" moves the ring', () => {
    const later = { ...pill, time: '11:30', later: { day: '2026-12-15', until: new Date(at('2026-12-15T12:30:00')).toISOString() } };
    expect(when(plan({ reminders: [later] })).slice(0, 2)).toEqual(['2026-12-15 12:30', '2026-12-16 11:30']);
  });

  it('a dose already logged is not asked for', () => {
    const basal: Reminder = { ...pill, id: 'b', kind: 'basal' };
    const dose: Entry = { id: 'e', kind: 'insulin', insulin: 'basal', value: 12, at: new Date(at('2026-12-15T11:00:00')).toISOString() } as Entry;
    expect(when(plan({ reminders: [basal], entries: [dose] }))[0]).toBe('2026-12-16 20:00');
    expect(when(plan({ reminders: [basal] }))[0]).toBe('2026-12-15 20:00');
  });

  it('an appointment: the evening before, then two hours ahead, however far it is', () => {
    const visit: Reminder = { id: 'v', kind: 'appointment', title: 'Dentiste', at: new Date(at('2027-02-10T15:00:00')).toISOString(), enabled: true };
    const list = plan({ reminders: [visit] });
    expect(when(list)).toEqual(['2027-02-09 18:00', '2027-02-10 13:00']);
    expect(list.map((x) => x.title)).toEqual(['Demain 15:00 · Dentiste', 'Dans 2 h · Dentiste']);
  });

  it('a reminder once, a date, and an injection every four weeks', () => {
    const once: Reminder = { id: 'o', kind: 'custom', title: 'Appeler', at: new Date(at('2026-12-18T09:00:00')).toISOString(), enabled: true };
    const dated: Reminder = { id: 'd', kind: 'custom', title: 'Papiers', nextDue: '2026-12-20', enabled: true };
    const monthly: Reminder = { ...pill, id: 'm', everyDays: 28, nextDue: '2027-01-08' };
    expect(when(plan({ reminders: [once] }))).toEqual(['2026-12-18 09:00']);
    expect(when(plan({ reminders: [dated] }))).toEqual(['2026-12-20 09:00']);
    expect(when(plan({ reminders: [dated], alerts: { quiet: { from: '22:00', to: '10:00' } } }))).toEqual(['2026-12-20 10:00']);
    expect(when(plan({ reminders: [monthly] }))).toEqual(['2027-01-08 20:00']);
  });

  it('a sensor to change: the evening before, then at its time, held by quiet hours and rung once', () => {
    const item = { id: 'i', name: 'CGM sensor', qty: 3, unit: 'u', changeEveryDays: 10, lastChangedAt: at('2026-12-07T23:00:00') } as unknown as Item;
    const change: Reminder = { id: 'c', kind: 'change', title: 'CGM sensor', itemId: 'i', enabled: true };
    expect(when(plan({ reminders: [change], items: [item] })).slice(0, 2)).toEqual(['2026-12-16 20:00', '2026-12-17 23:00']);
    const alerts = { quiet: { from: '22:00', to: '07:00' } };
    const held = plan({ reminders: [change], items: [item], alerts });
    expect(when(held).slice(0, 2)).toEqual(['2026-12-16 20:00', '2026-12-18 07:00']);
    expect(plan({ reminders: [change], items: [item], alerts }, held.map((x) => x.key))).toEqual([]);
  });

  it('a low reading is checked again after 15 minutes', () => {
    const low = { id: 'g', kind: 'glucose', value: 55, at: new Date(NOW - 5 * 60_000).toISOString() } as Entry;
    expect(when(plan({ entries: [low] }))).toEqual(['2026-12-15 12:10']);
    // A newer reading: nothing to check any more.
    expect(plan({ entries: [low, { ...low, id: 'h', value: 110, at: new Date(NOW - 60_000).toISOString() }] })).toEqual([]);
  });

  it('the evening and the week, as chosen', () => {
    const list = plan({ reminders: [pill], dayPush: { evening: true, time: '21:30', weekly: true } });
    expect(when(list.filter((x) => x.key.startsWith('day:close'))).slice(0, 2)).toEqual(['2026-12-15 21:30', '2026-12-16 21:30']);
    expect(when(list.filter((x) => x.key.startsWith('day:week')))).toEqual(['2026-12-20 18:00', '2026-12-27 18:00']);
  });

  it('never asks the iPhone for more than it keeps: the far repeats go first', () => {
    const many = Array.from({ length: 4 }, (_, n) => ({ ...pill, id: `m${n}`, time: `0${n + 6}:00`, insist: true }));
    const list = plan({ reminders: many });
    expect(list.length).toBeLessThanOrEqual(MAX_RINGS);
    expect(list.filter((x) => x.key.startsWith('m0:2026-12-16'))).toHaveLength(4);
    expect(list.filter((x) => x.key.startsWith('m0:2026-12-20'))).toHaveLength(1);
    const lots = plan({ reminders: Array.from({ length: 9 }, (_, n) => ({ ...pill, id: `m${n}`, time: `1${n}:30` })) });
    expect(lots).toHaveLength(MAX_RINGS);
    expect(lots.filter((x) => x.body.startsWith('Ouvrez remeed'))).toEqual([lots[MAX_RINGS - 1]]);
  });
});
