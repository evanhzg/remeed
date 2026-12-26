// The push function runs in UTC; so do these tests.
process.env.TZ = 'UTC';

import { describe, expect, it } from 'vitest';
import type { Entry } from './diabetes';
import { laterUntil, notThisTime, ringLater, waiting } from './insist';
import { alertPush, planAlerts, planSettled, settledPush, planPushes, type PushInput } from './pushPlan';
import { cleanAlerts, quietAt } from './quiet';
import { type Reminder, resolve } from './reminders';

const paris = (iso: string) => Date.parse(`${iso}+01:00`);
const pill: Reminder = { id: 'p', kind: 'custom', title: 'Comprimé', time: '21:00', everyDays: 1, enabled: true, insist: true };
const basal: Reminder = { ...pill, id: 'b', kind: 'basal', title: 'Insuline lente', time: '23:30' };
const plan = (p: Partial<PushInput>) => planPushes({ now: paris('2026-12-15T21:00:30'), tz: 'Europe/Paris', lang: 'fr', reminders: [pill], entries: [], items: [], ...p });
const dose = (iso: string) => ({ id: iso, at: new Date(paris(iso)).toISOString(), kind: 'insulin', insulin: 'basal', value: 18 }) as Entry;
const keys = (p: Partial<PushInput>) => plan(p).map((x) => x.key);

describe('a reminder that insists', () => {
  it('rings at its time, then 15 min, 30 min and 1 h later, each once, and stops', () => {
    const seen: string[] = [];
    for (let m = 0; m <= 240; m++) for (const k of keys({ now: paris('2026-12-15T21:00:00') + m * 60_000 })) if (!seen.includes(k)) seen.push(`${k}`);
    expect(seen).toEqual(['p:2026-12-15', 'p:2026-12-15:1', 'p:2026-12-15:2', 'p:2026-12-15:3']);
  });

  it('opens the question; only the first ring may reach the circle', () => {
    expect(plan({})[0]).toMatchObject({ url: '/?due=p&day=2026-12-15', category: 'reminders' });
    const again = plan({ now: paris('2026-12-15T21:16:00') })[0];
    expect(again.category).toBeUndefined();
    expect(again.body).toBe('Toujours pas noté (prévu à 21:00).');
  });

  it('stops once done or skipped, and not for yesterday’s answer', () => {
    const now = paris('2026-12-15T21:20:00');
    expect(keys({ now, reminders: [{ ...pill, lastDone: new Date(paris('2026-12-15T21:05:00')).toISOString() }] })).toEqual([]);
    expect(keys({ now, reminders: [{ ...pill, later: { day: '2026-12-15' } }] })).toEqual([]);
    expect(keys({ now, reminders: [{ ...pill, later: { day: '2026-12-14' } }] })).toEqual(['p:2026-12-15:1']);
  });

  it('one that does not insist rings once, as before', () => {
    const r = { ...pill, insist: undefined };
    const act = { reminder: 'p', day: '2026-12-15', occurrence: '2026-12-15 21:00', at: paris('2026-12-15T21:00:00'), done: 'server', due: '/?due=p&day=2026-12-15' };
    expect(plan({ reminders: [r] })).toEqual([{ key: 'p:2026-12-15', title: 'Comprimé', body: '21:00', url: '/', category: 'reminders', act }]);
    expect(keys({ reminders: [r], now: paris('2026-12-15T22:30:00') })).toEqual(['p:2026-12-15']);
  });
});

describe('later', () => {
  const until = new Date(paris('2026-12-15T21:40:00')).toISOString();
  it('is quiet until then, rings again, and follows up from there', () => {
    const reminders = [{ ...pill, later: { day: '2026-12-15', until } }];
    expect(keys({ reminders, now: paris('2026-12-15T21:39:00') })).toEqual([]);
    const [k] = keys({ reminders, now: paris('2026-12-15T21:40:30') });
    expect(k).toMatch(/^p:2026-12-15:l\d+$/);
    expect(keys({ reminders, now: paris('2026-12-15T21:56:00') })).toEqual([`${k}:1`]);
  });

  it('works for a reminder that does not insist, even past midnight', () => {
    const r = { ...pill, insist: undefined, time: '23:30' };
    const reminders = [{ ...r, later: { day: '2026-12-15', until: new Date(paris('2026-12-16T00:10:00')).toISOString() } }];
    expect(keys({ reminders, now: paris('2026-12-16T00:05:00') })).toEqual([]);
    expect(keys({ reminders, now: paris('2026-12-16T00:11:00') })).toHaveLength(1);
    expect(keys({ reminders: [r], now: paris('2026-12-16T00:11:00') })).toEqual([]);
  });

  it('shows on the screen', () => {
    const now = Date.parse('2026-12-15T21:05:00Z');
    const o = waiting(pill, now)!;
    const r = { ...pill, ...ringLater(o, 30, now) };
    expect(laterUntil(r, o.day)).toBe(now + 30 * 60_000);
    expect(resolve(r, { now })).toMatchObject({ state: 'overdue', laterAt: now + 30 * 60_000 });
    expect(resolve({ ...pill, ...notThisTime(o) }, { now })).toMatchObject({ state: 'done', skipped: true });
    expect(resolve({ ...pill, ...notThisTime(o) }, { now: now + 86_400_000 }).skipped).toBeUndefined();
  });
});

describe('around midnight', () => {
  it('still asks for the dose of 23:30 at 00:20, under its own day', () => {
    expect(keys({ reminders: [basal], now: paris('2026-12-16T00:20:00') })).toEqual(['b:2026-12-15:2']);
  });

  it('a dose logged at 00:25 answers last night, not tonight', () => {
    const entries = [dose('2026-12-16T00:25:00')];
    expect(keys({ reminders: [basal], entries, now: paris('2026-12-16T00:31:00') })).toEqual([]);
    expect(keys({ reminders: [basal], entries, now: paris('2026-12-16T23:30:30') })).toEqual(['b:2026-12-16']);
    expect(keys({ reminders: [basal], entries: [dose('2026-12-16T20:00:00')], now: paris('2026-12-16T23:30:30') })).toEqual([]);
  });
});

describe('telling a relative', () => {
  const r = { ...pill, alert: ['ana', 'ana', 'bob'] };
  const at = (iso: string, reminder: Reminder = r) => planAlerts({ now: paris(iso), tz: 'Europe/Paris', reminders: [reminder], entries: [] });

  it('waits for 1 h 30 without an answer, and gives up after 4 h', () => {
    expect(at('2026-12-15T22:29:00')).toEqual([]);
    expect(at('2026-12-15T22:30:00')).toMatchObject([{ to: ['ana', 'bob'], scope: 'reminders', key: 'undone:p:2026-12-15' }]);
    expect(at('2026-12-16T00:50:00')).toHaveLength(1);
    expect(at('2026-12-16T01:01:00')).toEqual([]);
  });

  it('never when done, skipped, put off, off, or without insisting', () => {
    const t = '2026-12-15T22:40:00';
    expect(at(t, { ...r, lastDone: new Date(paris('2026-12-15T22:00:00')).toISOString() })).toEqual([]);
    expect(at(t, { ...r, later: { day: '2026-12-15' } })).toEqual([]);
    expect(at(t, { ...r, later: { day: '2026-12-15', until: new Date(paris('2026-12-15T22:30:00')).toISOString() } })).toEqual([]);
    expect(at(t, { ...r, enabled: false })).toEqual([]);
    expect(at(t, { ...r, insist: undefined })).toEqual([]);
    expect(at(t, { ...r, alert: undefined })).toEqual([]);
  });

  it('never for the check-in, and needs the diabetes to be shared for a dose', () => {
    expect(at('2026-12-15T22:40:00', { ...r, preset: 'check-in' })).toEqual([]);
    const late = planAlerts({ now: paris('2026-12-16T01:05:00'), tz: 'Europe/Paris', reminders: [{ ...basal, alert: ['ana'] }], entries: [] });
    expect(late).toMatchObject([{ scope: 'diabetes' }]);
    expect(alertPush(late[0], { id: 'o', name: 'Evan' }, 'fr', true)).toEqual({
      key: 'circle:o:undone:b:2026-12-15',
      title: 'Evan : toujours pas noté',
      body: 'Insuline basale, prévu à 23:30. Un message ou un appel ?',
      url: '/circle/o',
    });
  });
});

describe('the delay before a relative is told, and "it is done"', () => {
  const r: Reminder = { ...pill, alert: ['ana'] };
  const iso = (x: string) => new Date(paris(x)).toISOString();
  const input = (x: string, reminder: Reminder, entries: Entry[] = []) => ({ now: paris(x), tz: 'Europe/Paris', reminders: [reminder], entries });

  it('tells the relative whom it is for', () => {
    const [late] = planAlerts(input('2026-12-15T22:30:00', { ...r, for: { id: 'pm', name: 'Mamie', color: '#4f7cdb' } }));
    expect(alertPush(late, { id: 'o', name: 'Evan' }, 'fr', false).body).toContain(`${r.title} · Mamie`);
    const [plain] = planAlerts(input('2026-12-15T22:30:00', r));
    expect(alertPush(plain, { id: 'o', name: 'Evan' }, 'fr', false).body).not.toContain(' · ');
  });

  it('an intake reminder of a tagged item tells the relative whom it is for', () => {
    const doli = { id: 'i', name: 'Doliprane', icon: 'cube', unit: 'cp', qty: 12, minQty: 1, leadDays: 7, createdAt: 0, for: { id: 'pm', name: 'Mamie', color: '#4f7cdb' } };
    const [late] = planAlerts({ ...input('2026-12-15T22:30:00', { ...r, title: 'Doliprane', itemId: 'i' }), items: [doli] });
    expect(alertPush(late, { id: 'o', name: 'Evan' }, 'fr', false).body).toContain('Doliprane · Mamie');
  });

  it('follows the reminder, and an unknown delay is the usual one', () => {
    expect(planAlerts(input('2026-12-15T21:29:00', { ...r, alertAfter: 30 }))).toEqual([]);
    expect(planAlerts(input('2026-12-15T21:30:00', { ...r, alertAfter: 30 }))).toHaveLength(1);
    expect(planAlerts(input('2026-12-15T22:59:00', { ...r, alertAfter: 120 }))).toEqual([]);
    expect(planAlerts(input('2026-12-15T23:00:00', { ...r, alertAfter: 120 }))).toHaveLength(1);
    expect(planAlerts(input('2026-12-15T21:30:00', { ...r, alertAfter: 1 }))).toEqual([]);
  });

  it('says it is done under the same ring, only when it was', () => {
    const t = '2026-12-15T22:50:00';
    const done = { ...r, lastDone: iso('2026-12-15T22:45:00') };
    const [a] = planSettled(input(t, done));
    expect(a).toMatchObject({ to: ['ana'], key: 'undone:p:2026-12-15', time: '21:00' });
    expect(settledPush(a, { id: 'o', name: 'Evan' }, 'fr', false)).toMatchObject({ key: 'circle:o:settled:p:2026-12-15', title: "Evan : c’est fait", url: '/circle/o' });
    expect(planSettled(input(t, r))).toEqual([]);
    expect(planSettled(input(t, { ...r, later: { day: '2026-12-15' } }))).toEqual([]);
    expect(planSettled(input(t, { ...r, lastDone: iso('2026-12-14T21:05:00') }))).toEqual([]);
    expect(planSettled(input(t, { ...done, alert: undefined }))).toEqual([]);
    expect(planSettled(input('2026-12-16T09:30:00', done))).toEqual([]);
  });

  it('a dose logged after midnight settles last night', () => {
    const late = planSettled(input('2026-12-16T01:20:00', { ...basal, alert: ['ana'] }, [dose('2026-12-16T01:15:00')]));
    expect(late).toMatchObject([{ key: 'undone:b:2026-12-15', scope: 'diabetes' }]);
  });

  it('a one-off that switches off once done still settles', () => {
    const call: Reminder = { id: 'call', kind: 'custom', title: 'Appeler', at: iso('2026-12-15T09:00:00'), enabled: false, insist: true, alert: ['ana'], lastDone: iso('2026-12-15T10:40:00') };
    expect(planSettled(input('2026-12-15T10:41:00', call))).toMatchObject([{ key: 'undone:call:2026-12-15' }]);
  });
});

describe('quiet hours', () => {
  const night = { quiet: { from: '22:30', to: '07:30' } };
  const h = (iso: string) => Date.parse(`${iso}Z`);
  it('cross midnight, or not', () => {
    expect(quietAt(night, h('2026-12-15T22:29:00'))).toMatchObject({ on: false, end: h('2026-12-15T07:30:00') });
    expect(quietAt(night, h('2026-12-15T22:30:00'))).toEqual({ on: true, start: h('2026-12-15T22:30:00'), end: h('2026-12-16T07:30:00') });
    expect(quietAt(night, h('2026-12-16T03:00:00'))).toEqual({ on: true, start: h('2026-12-15T22:30:00'), end: h('2026-12-16T07:30:00') });
    expect(quietAt(night, h('2026-12-16T07:30:00'))!.on).toBe(false);
    const nap = { quiet: { from: '13:00', to: '15:00' } };
    expect(quietAt(nap, h('2026-12-16T14:00:00'))!.on).toBe(true);
    expect(quietAt(nap, h('2026-12-16T12:00:00'))).toEqual({ on: false, start: h('2026-12-15T13:00:00'), end: h('2026-12-15T15:00:00') });
    expect(quietAt({}, 0)).toBeNull();
  });

  it('keeps only what makes sense', () => {
    expect(cleanAlerts(null)).toBeNull();
    expect(cleanAlerts({})).toEqual({});
    expect(cleanAlerts({ quiet: { from: '25:00', to: '07:00' } })).toEqual({});
    expect(cleanAlerts({ quiet: { from: '07:00', to: '07:00' } })).toEqual({});
    expect(cleanAlerts({ ...night, other: 1 })).toEqual(night);
  });

  it('hold a change until morning, never a reminder at its time, a follow-up or a low', () => {
    const sensor = { id: 's', name: 'CGM sensor', icon: 'radio', unit: 'u', qty: 9, changeEveryDays: 7, lastChangedAt: paris('2026-12-08T23:00:00') } as unknown as PushInput['items'][number];
    const change: Reminder = { id: 'c', kind: 'change', title: '', itemId: 's', enabled: true };
    const low = { id: 'g', at: new Date(paris('2026-12-15T23:00:00')).toISOString(), kind: 'glucose', value: 55 } as Entry;
    const all = { items: [sensor], reminders: [change, { ...pill, time: '23:00' }], entries: [low], alerts: night };
    expect(keys({ ...all, now: paris('2026-12-15T23:20:00') })).toEqual(['p:2026-12-15:1', 'recheck:g']);
    expect(keys({ ...all, entries: [], now: paris('2026-12-16T07:31:00') })).toEqual([`c:${paris('2026-12-15T23:00:00') + 3_600_000}`]);
  });
});

describe('a reminder once, at a set moment', () => {
  const call: Reminder = { id: 'call', kind: 'custom', title: 'Appeler Marc', at: new Date(paris('2026-12-15T09:00:00')).toISOString(), enabled: true, insist: true, alert: ['ana'] };
  it('rings at its time, again until done, and tells the relative', () => {
    expect(keys({ reminders: [call], now: paris('2026-12-15T08:59:00') })).toEqual([]);
    expect(plan({ reminders: [call], now: paris('2026-12-15T09:00:30') })).toEqual([
      {
        key: 'call:2026-12-15',
        title: 'Appeler Marc',
        body: '09:00',
        url: '/?due=call&day=2026-12-15',
        category: 'reminders',
        act: { reminder: 'call', day: '2026-12-15', occurrence: '2026-12-15 09:00', at: paris('2026-12-15T09:00:00'), done: 'server', due: '/?due=call&day=2026-12-15' },
      },
    ]);
    expect(keys({ reminders: [call], now: paris('2026-12-15T09:31:00') })).toEqual(['call:2026-12-15:2']);
    expect(keys({ reminders: [{ ...call, lastDone: new Date(paris('2026-12-15T09:10:00')).toISOString() }], now: paris('2026-12-15T09:31:00') })).toEqual([]);
    const told = planAlerts({ now: paris('2026-12-15T10:31:00'), tz: 'Europe/Paris', reminders: [call], entries: [] });
    expect(alertPush(told[0], { id: 'o', name: 'Evan' }, 'fr', false).body).toBe('Appeler Marc, prévu à 09:00. Un message ou un appel ?');
  });
  it('not the next day, and never on another day', () => {
    expect(keys({ reminders: [{ ...call, insist: undefined }], now: paris('2026-12-16T09:00:30') })).toEqual([]);
    expect(keys({ reminders: [call], now: paris('2026-12-16T09:00:30') })).toEqual([]);
  });
});
