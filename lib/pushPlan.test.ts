// The push function runs in UTC; so do these tests.
process.env.TZ = 'UTC';

import { describe, expect, it } from 'vitest';
import { memberPushes } from './circle';
import type { Entry } from './diabetes';
import type { Step } from './goals';
import type { Item } from './predict';
import { offsetMs, planPushes, type PushInput } from './pushPlan';
import type { Reminder } from './reminders';

const H = 3_600_000;
// Paris is UTC+1 in December: 21:30 in Paris is 20:30 UTC.
const paris = (iso: string) => Date.parse(`${iso}+01:00`);
const basal: Reminder = { id: 'b', kind: 'basal', title: 'Insuline lente', time: '21:00', everyDays: 1, enabled: true };
const input = (p: Partial<PushInput>): PushInput => ({ now: paris('2026-12-15T21:30:00'), tz: 'Europe/Paris', lang: 'fr', reminders: [], entries: [], items: [], ...p });

describe('time zones', () => {
  it('knows the Paris offset in winter and summer', () => {
    expect(offsetMs('Europe/Paris', Date.parse('2026-12-15T12:00:00Z'))).toBe(H);
    expect(offsetMs('Europe/Paris', Date.parse('2026-07-15T12:00:00Z'))).toBe(2 * H);
    expect(offsetMs('UTC', Date.parse('2026-07-15T12:00:00Z'))).toBe(0);
  });
});

describe('basal', () => {
  it('rings after 21:00 Paris time when no basal dose is logged', () => {
    expect(planPushes(input({ reminders: [basal] }))).toEqual([
      {
        key: 'b:2026-12-15',
        title: 'Insuline lente',
        body: "Pas encore notée aujourd’hui (21:00).",
        url: '/log?insulin=basal',
        category: 'diabetes',
        // "Fait" opens the log, as in the app: a dose is never written from a notification.
        act: { reminder: 'b', day: '2026-12-15', occurrence: '2026-12-15 21:00', at: paris('2026-12-15T21:00:00'), done: '/log?insulin=basal', due: '/?due=b&day=2026-12-15' },
      },
    ]);
  });

  it('stays quiet before 21:00 Paris (20:30 Paris is 19:30 UTC)', () => {
    expect(planPushes(input({ reminders: [basal], now: paris('2026-12-15T20:30:00') }))).toEqual([]);
  });

  it('stays quiet once a basal dose is logged that Paris day', () => {
    // 00:30 Paris on the 15th is still the 14th in UTC: it must count for the 15th.
    const e: Entry = { id: 'e', at: new Date(paris('2026-12-15T00:30:00')).toISOString(), kind: 'insulin', insulin: 'basal', value: 18 } as Entry;
    expect(planPushes(input({ reminders: [basal], entries: [e] }))).toEqual([]);
  });

  it('counts the pump auto basal of the day as done, not yesterday’s', () => {
    const auto = (iso: string): Entry => ({ id: iso, at: new Date(paris(iso)).toISOString(), kind: 'insulin', insulin: 'basal', value: 0.05, source: 'pump', auto: true });
    expect(planPushes(input({ reminders: [basal], entries: [auto('2026-12-15T20:55:00')] }))).toEqual([]);
    expect(planPushes(input({ reminders: [basal], entries: [auto('2026-12-14T23:55:00')] }))).toHaveLength(1);
  });

  it('gives up 3 hours after the time', () => {
    expect(planPushes(input({ reminders: [basal], now: paris('2026-12-16T00:30:00') }))).toEqual([]);
  });

  it('speaks English when asked', () => {
    expect(planPushes(input({ reminders: [basal], lang: 'en' }))[0].title).toBe('Basal insulin');
  });
});

describe('dated reminders and changes', () => {
  it('announces a follow-up on its day, from 9:00', () => {
    const r: Reminder = { id: 'a', kind: 'appointment', title: 'Diabétologue', nextDue: '2026-12-15', everyDays: 91, enabled: true };
    expect(planPushes(input({ reminders: [r], now: paris('2026-12-15T08:30:00') }))).toEqual([]);
    expect(planPushes(input({ reminders: [r], now: paris('2026-12-15T09:05:00') }))[0]).toMatchObject({ key: 'a:2026-12-15', title: 'Diabétologue' });
  });

  const sensor: Item = {
    id: 'cgm', name: 'CGM sensor', icon: 'pulse', unit: 'pcs', qty: 3, minQty: 1, leadDays: 7, createdAt: 0,
    changeEveryDays: 14, lastChangedAt: paris('2026-12-01T19:00:00'),
  };
  const change: Reminder = { id: 'c', kind: 'change', title: 'CGM sensor', itemId: 'cgm', enabled: true };

  it('warns the evening before a change, then when it is due', () => {
    const eve = planPushes(input({ reminders: [change], items: [sensor], now: paris('2026-12-14T20:10:00') }));
    expect(eve[0]).toMatchObject({ title: 'Changer : Capteur CGM', body: 'Demain. Préparez-le ce soir.' });
    const due = planPushes(input({ reminders: [change], items: [sensor], now: paris('2026-12-15T19:05:00') }));
    expect(due[0]).toMatchObject({ title: 'Changer : Capteur CGM', body: "C’est le moment." });
    expect(due[0].key).not.toBe(eve[0].key);
  });

  it('ignores a change reminder whose stock item is gone', () => {
    expect(planPushes(input({ reminders: [change], items: [] }))).toEqual([]);
  });
});

describe('low glucose recheck', () => {
  const low = (minAgo: number, value = 62): Entry =>
    ({ id: `g${minAgo}`, at: new Date(paris('2026-12-15T21:30:00') - minAgo * 60_000).toISOString(), kind: 'glucose', value }) as Entry;

  it('asks for a recheck 15 minutes after a low reading', () => {
    expect(planPushes(input({ entries: [low(10)] }))).toEqual([]);
    expect(planPushes(input({ entries: [low(16)] }))).toEqual([
      { key: 'recheck:g16', title: 'Glycémie basse', body: 'Il y a 16 min : 62 mg/dL. Recontrôlez maintenant.', url: '/log', category: 'diabetes' },
    ]);
  });

  it('stays quiet when a newer reading exists, the reading is normal, or it is old', () => {
    expect(planPushes(input({ entries: [low(20), low(5, 110)] }))).toEqual([]);
    expect(planPushes(input({ entries: [low(20, 120)] }))).toEqual([]);
    expect(planPushes(input({ entries: [low(90)] }))).toEqual([]);
  });

  it('counts under 54 as low even when the owner’s low limit is lower', () => {
    const p = planPushes(input({ entries: [low(16, 52)], settings: { low: 50, veryLow: 40 } }));
    expect(p.map((x) => x.key)).toEqual(['recheck:g16']);
  });

  it('uses the owner’s unit', () => {
    const p = planPushes(input({ entries: [low(16)], settings: { unit: 'mmol/L' } }));
    expect(p[0].body).toContain('mmol/L');
  });
});

describe('appointments', () => {
  const a: Reminder = { id: 'p', kind: 'appointment', title: 'Psychiatre', practitioner: 'Dr X', at: new Date(paris('2026-12-16T14:30:00')).toISOString(), enabled: true };

  it('announces the evening before from 18:00, once', () => {
    expect(planPushes(input({ reminders: [a], now: paris('2026-12-15T17:55:00') }))).toEqual([]);
    const p = planPushes(input({ reminders: [a], now: paris('2026-12-15T18:05:00') }));
    expect(p).toHaveLength(1);
    expect(p[0]).toMatchObject({ title: 'Demain 14:30 · Psychiatre — Dr X' });
    const later = planPushes(input({ reminders: [a], now: paris('2026-12-15T21:00:00') }));
    expect(later[0].key).toBe(p[0].key);
  });

  it('rings 2 h before, with its own key', () => {
    expect(planPushes(input({ reminders: [a], now: paris('2026-12-16T11:00:00') }))).toEqual([]);
    const p = planPushes(input({ reminders: [a], now: paris('2026-12-16T12:32:00') }));
    expect(p[0].title).toBe('Dans 2 h · Psychiatre — Dr X');
    expect(p[0].key).toBe(`p:2h:${a.at}`);
  });

  it('says minutes when found late, and stays quiet once it began', () => {
    expect(planPushes(input({ reminders: [a], now: paris('2026-12-16T13:45:00') }))[0].title).toBe('Dans 45 min · Psychiatre — Dr X');
    expect(planPushes(input({ reminders: [a], now: paris('2026-12-16T14:35:00') }))).toEqual([]);
  });

  it('speaks English', () => {
    expect(planPushes(input({ reminders: [a], lang: 'en', now: paris('2026-12-15T19:00:00') }))[0].title).toBe('Tomorrow 14:30 · Psychiatre — Dr X');
  });
});

describe('stock, prescription and open insulin', () => {
  const at = (iso: string, p: Partial<PushInput>) => planPushes(input({ now: paris(iso), ...p }));
  // Counted on the morning of the first push below.
  const base = { icon: 'cube', unit: 'pcs', minQty: 1, leadDays: 7, createdAt: Date.parse('2026-12-15T08:00:00+01:00') };
  const strips: Item = { ...base, id: 's', name: 'Test strips', type: 'supply', qty: 20, usagePerDay: 4 };
  const restock = (iso: string) => ({ itemId: 's', reason: 'restock', delta: 10, at: paris(iso) });

  it('announces low stock by day, never at night, with one key per episode', () => {
    expect(at('2026-12-15T08:55:00', { items: [strips] })).toEqual([]);
    expect(at('2026-12-15T21:05:00', { items: [strips] })).toEqual([]);
    const first = at('2026-12-15T09:00:00', { items: [strips] });
    expect(first).toEqual([
      { key: 's:low:0', title: 'Bientôt à court : Bandelettes', body: "Plus que ~5 jours de Bandelettes. Pensez à l’ordonnance / la pharmacie.", url: '/lists/pharmacy', category: 'stock' },
    ]);
    expect(at('2026-12-17T14:00:00', { items: [{ ...strips, qty: 12 }] })[0].key).toBe(first[0].key);
  });

  it('starts a new episode only after a restock', () => {
    const moves = [restock('2026-12-10T10:00:00'), { itemId: 's', reason: 'use', delta: -1, at: paris('2026-12-14T10:00:00') }];
    expect(at('2026-12-15T10:00:00', { items: [strips], moves })[0].key).toBe(`s:low:${moves[0].at}`);
  });

  it('starts a new episode after a recount, and after a restock older than the moves read', () => {
    const countedAt = paris('2026-12-14T09:00:00');
    expect(at('2026-12-15T10:00:00', { items: [{ ...strips, countedAt }] })[0].key).toBe(`s:low:${countedAt}`);
    const correct = { itemId: 's', reason: 'correct', delta: 5, at: paris('2026-12-15T09:00:00') };
    expect(at('2026-12-15T10:00:00', { items: [strips], moves: [correct] })[0].key).toBe(`s:low:${correct.at}`);
    const old = restock('2026-10-01T10:00:00');
    expect(at('2026-12-15T10:00:00', { items: [strips], moves: [], restocks: [old] })[0].key).toBe(`s:low:${old.at}`);
  });

  it('stays quiet with enough stock or once the treatment is over', () => {
    expect(at('2026-12-15T10:00:00', { items: [{ ...strips, qty: 100 }] })).toEqual([]);
    const done: Item = { ...base, id: 'm', name: 'X', type: 'medication', qty: 0, details: { endDate: '2026-12-01' } };
    expect(at('2026-12-15T10:00:00', { items: [done] })).toEqual([]);
  });

  it('covers below-minimum without a usage rate, and an empty stock, in English', () => {
    const other: Item = { ...base, id: 'o', name: 'Wipes', qty: 1 };
    expect(at('2026-12-15T10:00:00', { items: [other], lang: 'en' })[0].body).toContain('Low stock: 1 pc of Wipes.');
    const pills = { ...other, unit: 'comprimés' };
    expect(at('2026-12-15T10:00:00', { items: [pills] })[0].body).toContain('Stock bas\u00a0: 1 comprimé de Wipes.');
    expect(at('2026-12-15T10:00:00', { items: [{ ...other, qty: 0 }], lang: 'en' })[0].body).toContain('No Wipes left.');
  });

  it('derives insulin usage from 14 days of the log', () => {
    const pen: Item = { ...base, id: 'i', name: 'Fiasp', type: 'insulin', qty: 2, minQty: 0, leadDays: 10, details: { unitsPerContainer: 300, kind: 'rapid' } };
    const doses = Array.from({ length: 14 }, (_, k) => ({ id: `d${k}`, kind: 'insulin', insulin: 'rapid', value: 80, at: new Date(paris('2026-12-15T08:00:00') - k * 24 * H).toISOString() }) as Entry);
    expect(at('2026-12-15T10:00:00', { items: [pen] })).toEqual([]);
    expect(at('2026-12-15T10:00:00', { items: [pen], entries: doses })[0].body).toContain('~7 jours');
  });

  const med = (rxEnd: string): Item => ({ ...base, id: 'm', name: 'Metformine', type: 'medication', qty: 500, details: { rxEnd, rxLeadDays: 14 } });

  it('announces a prescription once per end date, from 9:00, inside its window', () => {
    expect(at('2026-12-01T10:00:00', { items: [med('2026-12-20')] })).toEqual([]);
    expect(at('2026-12-15T08:00:00', { items: [med('2026-12-20')] })).toEqual([]);
    const p = at('2026-12-15T09:00:00', { items: [med('2026-12-20')] });
    expect(p[0]).toMatchObject({ key: 'm:rx:2026-12-20', title: "Fin d’ordonnance : Metformine", url: '/item/m' });
    expect(p[0].body).toContain('20/12/2026');
    expect(at('2026-12-16T09:00:00', { items: [med('2026-12-20')] })[0].key).toBe(p[0].key);
    expect(at('2026-12-15T09:00:00', { items: [med('2026-12-27')] })[0].key).toBe('m:rx:2026-12-27');
    expect(at('2026-12-21T09:00:00', { items: [med('2026-12-20')] })).toEqual([]);
  });

  const open = (openedAt: number): Item => ({ ...base, id: 'i', name: 'Lantus', type: 'insulin', qty: 5, details: { openedAt, openDays: 28 } });

  it('announces an open insulin on the day it expires only', () => {
    const openedAt = paris('2026-11-17T22:00:00');
    const items = [open(openedAt)];
    expect(at('2026-12-14T12:00:00', { items })).toEqual([]);
    expect(at('2026-12-15T08:00:00', { items })).toEqual([]);
    expect(at('2026-12-15T09:00:00', { items })[0]).toMatchObject({ key: `i:open:${openedAt}`, title: "À jeter aujourd’hui : Lantus" });
    expect(at('2026-12-16T09:00:00', { items })).toEqual([]);
    const next = paris('2026-11-18T08:00:00');
    expect(at('2026-12-16T09:00:00', { items: [open(next)] })[0].key).toBe(`i:open:${next}`);
  });

  it('counts calendar days and keeps the 9:00 start across a DST change', () => {
    // Opened at local midnight before the clocks go back on 25 October 2026: 28 days later is 7 November.
    const items = [open(Date.parse('2026-10-10T00:00:00+02:00'))];
    const run = (iso: string) => planPushes(input({ now: Date.parse(iso), items }));
    expect(run('2026-11-06T12:00:00+01:00')).toEqual([]);
    expect(run('2026-11-07T08:55:00+01:00')).toEqual([]);
    expect(run('2026-11-07T09:00:00+01:00')).toHaveLength(1);
    // Spring forward, 28 March 2027: 9:00 local is 07:00 UTC.
    const spring = [med('2027-04-05')];
    expect(planPushes(input({ now: Date.parse('2027-03-28T06:55:00Z'), items: spring }))).toEqual([]);
    expect(planPushes(input({ now: Date.parse('2027-03-28T07:00:00Z'), items: spring }))).toHaveLength(1);
  });
});

describe('goal steps', () => {
  const goal = { id: 'g1', title: 'Vacances', accent: 'blue' as const, createdAt: 1, updatedAt: 1 };
  const step = (p: Partial<Step> = {}): Step => ({ id: 's1', goalId: 'g1', title: 'Réserver le logement', kind: 'check', due: '2026-12-16', remind: true, createdAt: 1, updatedAt: 1, ...p });
  const at = (iso: string, p: Partial<PushInput> = {}) => planPushes(input({ now: paris(iso), goals: [goal], steps: [step()], ...p }));

  it('rings once on the due day from 9:00 Paris time, linking to the goal', () => {
    expect(at('2026-12-16T08:55:00')).toEqual([]);
    expect(at('2026-12-16T09:00:00')).toEqual([
      { key: 'step:s1:2026-12-16', title: 'Réserver le logement', body: "Étape prévue aujourd’hui · Vacances", url: '/goals/g1' },
    ]);
    // Same key all day: push_log sends it once.
    expect(at('2026-12-16T15:00:00')[0].key).toBe('step:s1:2026-12-16');
    expect(at('2026-12-16T21:05:00')).toEqual([]);
  });

  it('uses the person’s day and hour, not the server’s UTC ones', () => {
    // 10:00 on the 16th in Auckland (UTC+13) is 21:00 UTC on the 15th.
    const auckland = (p: Partial<PushInput>) => planPushes(input({ now: Date.parse('2026-12-15T21:00:00Z'), tz: 'Pacific/Auckland', goals: [goal], steps: [step()], ...p }));
    expect(auckland({})).toHaveLength(1);
    // 09:30 Paris is 08:30 UTC: rings, by the Paris clock.
    expect(at('2026-12-16T09:30:00')).toHaveLength(1);
    // 09:30 Paris on the 16th is still 03:30 on the 16th in New York: too early there.
    expect(planPushes(input({ now: paris('2026-12-16T09:30:00'), tz: 'America/New_York', goals: [goal], steps: [step()] }))).toEqual([]);
  });

  it('stays quiet for a step without its reminder, done, not today, or of an archived goal', () => {
    expect(at('2026-12-16T10:00:00', { steps: [step({ remind: false })] })).toEqual([]);
    expect(at('2026-12-16T10:00:00', { steps: [step({ done: true })] })).toEqual([]);
    expect(at('2026-12-16T10:00:00', { steps: [step({ kind: 'counter', value: 3, target: 3 })] })).toEqual([]);
    expect(at('2026-12-16T10:00:00', { steps: [step({ due: '2026-12-15' })] })).toEqual([]);
    expect(at('2026-12-16T10:00:00', { goals: [{ ...goal, archived: true }] })).toEqual([]);
    expect(at('2026-12-16T10:00:00', { goals: [] })).toEqual([]);
  });

  it('speaks English when asked, and never reaches the circle', () => {
    const pushes = at('2026-12-16T10:00:00', { lang: 'en' });
    expect(pushes[0].body).toBe('Step due today · Vacances');
    expect(memberPushes(pushes, { owner_id: 'o', scopes: ['diabetes', 'reminders', 'stock', 'lists'], notify: ['diabetes', 'reminders', 'stock', 'lists'] }, 'Owner')).toEqual([]);
  });
});

describe('whom a push is for (R068)', () => {
  const MAMIE = { id: 'pm', name: 'Mamie', color: '#4f7cdb' };
  const doli: Reminder = { id: 'd', kind: 'custom', title: 'Doliprane', time: '21:00', everyDays: 1, enabled: true, for: MAMIE };

  it('names the person after the title; one for the main person is unchanged', () => {
    const [push] = planPushes(input({ reminders: [doli] }));
    expect(push.title).toBe('Doliprane · Mamie');
    const [mine] = planPushes(input({ reminders: [{ ...doli, for: undefined }] }));
    expect(mine.title).toBe('Doliprane');
  });

  it('a reminder from a stock item is for the item\'s person', () => {
    const sensor: Item = { id: 'cgm', name: 'CGM sensor', icon: 'pulse', unit: 'pcs', qty: 3, minQty: 1, leadDays: 7, createdAt: 0, changeEveryDays: 14, lastChangedAt: paris('2026-12-01T19:00:00'), for: MAMIE };
    const change: Reminder = { id: 'c', kind: 'change', title: 'CGM sensor', itemId: 'cgm', enabled: true };
    const [due] = planPushes(input({ reminders: [change], items: [sensor], now: paris('2026-12-15T19:05:00') }));
    expect(due.title).toBe('Changer\u00a0: Capteur CGM · Mamie');
  });

  it('a stock push names the item\'s person', () => {
    const strips: Item = { icon: 'cube', unit: 'pcs', minQty: 1, leadDays: 7, createdAt: Date.parse('2026-12-15T08:00:00+01:00'), id: 's', name: 'Test strips', type: 'supply', qty: 20, usagePerDay: 4, for: MAMIE };
    const [low] = planPushes(input({ items: [strips], now: paris('2026-12-15T09:00:00') }));
    expect(low).toMatchObject({ title: 'Bientôt à court\u00a0: Bandelettes · Mamie', body: "Plus que ~5 jours de Bandelettes. Pensez à l’ordonnance / la pharmacie." });
  });
});
