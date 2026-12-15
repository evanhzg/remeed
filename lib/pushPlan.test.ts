// The push function runs in UTC; so do these tests.
process.env.TZ = 'UTC';

import { describe, expect, it } from 'vitest';
import type { Entry } from './diabetes';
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
      { key: 'b:2026-12-15', title: 'Insuline lente', body: "Pas encore notée aujourd'hui (21:00).", url: '/remeed/log?insulin=basal' },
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
    expect(eve[0]).toMatchObject({ title: 'Changer : Capteur CGM', body: 'Demain. Préparez-le ce soir.' });
    const due = planPushes(input({ reminders: [change], items: [sensor], now: paris('2026-12-15T19:05:00') }));
    expect(due[0]).toMatchObject({ title: 'Changer : Capteur CGM', body: "C'est le moment." });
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
      { key: 'recheck:g16', title: 'Glycémie basse', body: 'Il y a 16 min : 62 mg/dL. Recontrôlez maintenant.', url: '/remeed/log' },
    ]);
  });

  it('stays quiet when a newer reading exists, the reading is normal, or it is old', () => {
    expect(planPushes(input({ entries: [low(20), low(5, 110)] }))).toEqual([]);
    expect(planPushes(input({ entries: [low(20, 120)] }))).toEqual([]);
    expect(planPushes(input({ entries: [low(90)] }))).toEqual([]);
  });

  it('uses the owner’s unit', () => {
    const p = planPushes(input({ entries: [low(16)], settings: { unit: 'mmol/L' } }));
    expect(p[0].body).toContain('mmol/L');
  });
});
