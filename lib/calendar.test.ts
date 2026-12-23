import { describe, expect, it } from 'vitest';
import { addMonths, ahead, calendar, type CalEvent, monthGrid, standsOut, weekOf } from './calendar';
import type { Goal, Step } from './goals';
import type { Item } from './predict';
import type { Reminder } from './reminders';

const now = new Date('2027-01-12T10:00:00').getTime();
const brief = (m: Map<string, CalEvent[]>) => Object.fromEntries([...m].map(([d, l]) => [d, l.map((e) => `${e.kind}:${e.title}${e.done ? ' ✓' : ''}${e.late ? ' !' : ''}${e.daily ? ' ·' : ''}${e.proposed ? ' ?' : ''}`)]));
const r = (x: Partial<Reminder>): Reminder => ({ id: x.title ?? 'r', kind: 'custom', title: 'r', enabled: true, ...x });

describe('the grid', () => {
  it('weeks start on Monday and cover the month', () => {
    const jan = monthGrid('2027-01');
    expect(jan[0]).toBe('2026-12-28');
    expect(jan.at(-1)).toBe('2027-01-31');
    expect(jan.length % 7).toBe(0);
    expect(monthGrid('2027-02')).toHaveLength(28);
    expect(weekOf('2027-01-17')).toEqual(['2027-01-11', '2027-01-12', '2027-01-13', '2027-01-14', '2027-01-15', '2027-01-16', '2027-01-17']);
    expect(addMonths('2027-01', -1)).toBe('2026-12');
    expect(addMonths('2027-01', 13)).toBe('2028-02');
  });

  it('days across a change of hour are still days', () => {
    expect(monthGrid('2027-03').filter((d) => d.startsWith('2027-03'))).toHaveLength(31);
  });
});

describe('what falls on each day', () => {
  it('routines from today on, daily ones marked, done today when done', () => {
    const list = [r({ title: 'Comprimé', time: '09:00', lastDone: new Date('2027-01-12T09:05:00').toISOString() }), r({ title: 'Bain', time: '20:00', everyDays: 3, nextDue: '2027-01-11' })];
    expect(brief(calendar({ now, reminders: list }, '2027-01-10', '2027-01-15'))).toEqual({
      '2027-01-12': ['reminder:Comprimé ✓ ·'],
      '2027-01-13': ['reminder:Comprimé ·'],
      '2027-01-14': ['reminder:Comprimé ·', 'reminder:Bain'],
      '2027-01-15': ['reminder:Comprimé ·'],
    });
  });

  it('appointments, past or proposed again; dated reminders with their repeats; nothing when off', () => {
    const list = [
      r({ title: 'Dentiste', kind: 'appointment', at: new Date('2027-01-05T14:30:00').toISOString(), everyWeeks: 2 }),
      r({ title: 'Ophtalmo', kind: 'appointment', at: new Date('2027-01-20T09:00:00').toISOString() }),
      r({ title: 'Ordonnance', nextDue: '2027-01-08', everyDays: 10 }),
      r({ title: 'Éteint', nextDue: '2027-01-15', enabled: false }),
    ];
    expect(brief(calendar({ now, reminders: list }, '2027-01-01', '2027-01-31'))).toEqual({
      '2027-01-05': ['appointment:Dentiste ✓'],
      '2027-01-08': ['reminder:Ordonnance !'],
      '2027-01-18': ['reminder:Ordonnance'],
      '2027-01-19': ['appointment:Dentiste ?'],
      '2027-01-20': ['appointment:Ophtalmo'],
      '2027-01-28': ['reminder:Ordonnance'],
    });
  });

  it('a device change repeats with its cycle; stock runs out on its day', () => {
    const sensor = { id: 's', name: 'Capteur', icon: 'radio', unit: 'u', qty: 3, changeEveryDays: 7, lastChangedAt: new Date('2027-01-06T08:00:00').getTime() } as unknown as Item;
    const pills = { id: 'p', name: 'Comprimés', icon: 'medkit', unit: 'u', qty: 10, usagePerDay: 2 } as unknown as Item;
    const out = calendar({ now, reminders: [r({ title: 'x', kind: 'change', itemId: 's' })], items: [sensor, pills] }, '2027-01-12', '2027-01-31');
    expect(brief(out)).toEqual({
      '2027-01-13': ['change:Capteur'],
      '2027-01-17': ['runout:Comprimés'],
      '2027-01-20': ['change:Capteur'],
      '2027-01-27': ['change:Capteur'],
    });
    expect(out.get('2027-01-13')![0].at).toBe(new Date('2027-01-13T08:00:00').getTime());
  });

  it('goals: steps by due day, late or done; chapters and targets; nothing from archived goals', () => {
    const goal = (id: string, x: Partial<Goal> = {}): Goal => ({ id, title: id, accent: 'sage', createdAt: 0, updatedAt: 0, ...x });
    const step = (title: string, due: string, x: Partial<Step> = {}): Step => ({ id: title, goalId: 'Marathon', title, kind: 'check', due, createdAt: 0, updatedAt: 0, ...x });
    const out = calendar(
      {
        now,
        reminders: [],
        goals: [goal('Marathon', { target: '2027-01-30', chapters: [{ name: 'Semaine 1', due: '2027-01-17' }] }), goal('Ancien', { archived: true, target: '2027-01-20' })],
        steps: [step('Fractionné', '2027-01-10'), step('Footing', '2027-01-11', { done: true }), step('Sortie longue', '2027-01-17'), { ...step('Vieux', '2027-01-15'), goalId: 'Ancien' }],
      },
      '2027-01-01',
      '2027-01-31',
    );
    expect(brief(out)).toEqual({
      '2027-01-10': ['step:Fractionné !'],
      '2027-01-11': ['step:Footing ✓'],
      '2027-01-17': ['chapter:Semaine 1', 'step:Sortie longue'],
      '2027-01-30': ['goal:Marathon'],
    });
    expect(out.get('2027-01-17')![1]).toMatchObject({ sub: 'Marathon', accent: 'sage', goalId: 'Marathon' });
  });

  it('whole days first, then by time', () => {
    const list = [r({ title: 'Soir', time: '21:00' }), r({ title: 'Matin', time: '08:00' }), r({ title: 'Courrier', nextDue: '2027-01-13' })];
    expect(brief(calendar({ now, reminders: list }, '2027-01-13', '2027-01-13'))['2027-01-13']).toEqual(['reminder:Courrier', 'reminder:Matin ·', 'reminder:Soir ·']);
  });
});

describe('late routines and the coming days', () => {
  it('a routine whose hour passed today is late, and stands out though daily', () => {
    const out = calendar({ now, reminders: [r({ title: 'Matin', time: '08:00' }), r({ title: 'Soir', time: '21:00' })] }, '2027-01-12', '2027-01-13');
    expect(brief(out)).toEqual({ '2027-01-12': ['reminder:Matin ! ·', 'reminder:Soir ·'], '2027-01-13': ['reminder:Matin ·', 'reminder:Soir ·'] });
    expect(out.get('2027-01-12')!.map(standsOut)).toEqual([true, false]);
  });

  // The same in both zones: days are local days, whatever the clocks did.
  for (const zone of ['Europe/Paris', 'UTC']) {
    it(`groups days into today, tomorrow, this week and later, over a month end and a change of hour (${zone})`, () => {
      const before = process.env.TZ;
      process.env.TZ = zone;
      try {
        const due = (day: string) => r({ title: day, nextDue: day });
        const groups = (today: string, days: string[]) =>
          ahead(calendar({ now: new Date(`${today}T12:00:00`).getTime(), reminders: days.map(due) }, today, '2027-12-31'), today).map((d) => `${d.day} ${d.group}`);
        // Thursday; the clocks go forward on Sunday the 28th.
        expect(groups('2027-03-25', ['2027-03-25', '2027-03-26', '2027-03-28', '2027-03-29'])).toEqual(['2027-03-25 today', '2027-03-26 tomorrow', '2027-03-28 week', '2027-03-29 later']);
        // Sunday, the last of October: tomorrow is in another week and another month.
        expect(groups('2027-10-31', ['2027-11-01', '2027-11-02'])).toEqual(['2027-11-01 tomorrow', '2027-11-02 later']);
      } finally {
        if (before === undefined) delete process.env.TZ;
        else process.env.TZ = before;
      }
    });
  }

  it('skips days with only what comes back every day', () => {
    const out = calendar({ now, reminders: [r({ title: 'Soir', time: '21:00' })] }, '2027-01-12', '2027-01-20');
    expect(ahead(out, '2027-01-12')).toEqual([]);
  });
});
