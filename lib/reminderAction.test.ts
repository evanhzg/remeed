// The reminder-action function runs in UTC; so do these tests.
process.env.TZ = 'UTC';

import { describe, expect, it } from 'vitest';
import { planDone, planUse } from './consume';
import type { Entry } from './diabetes';
import type { Item } from './predict';
import { planPushes } from './pushPlan';
import { type ActionInput, doneInPlace, NOTIFICATION_LATER_MIN, planAction } from './reminderAction';
import { CHECK_IN, type Reminder } from './reminders';
import type { Move } from './store';

// Paris is UTC+1 in December.
const paris = (iso: string) => Date.parse(`${iso}+01:00`);
const pill: Reminder = { id: 'p', kind: 'custom', title: 'Comprimé', time: '21:00', everyDays: 1, enabled: true, itemId: 'i', uses: 2 };
const box: Item = { id: 'i', name: 'Comprimés', icon: 'pill', unit: 'comprimés', qty: 10 } as Item;

/** The ring as the push function signs it. */
function ringOf(r: Reminder, now: number) {
  const p = planPushes({ now, tz: 'Europe/Paris', lang: 'fr', reminders: [r], entries: [], items: [box] }).find((x) => x.act);
  if (!p?.act) throw new Error('no ring');
  return { r: p.act.reminder, d: p.act.day, o: p.act.occurrence, t: p.act.at };
}

const input = (over: Partial<ActionInput> & { reminder?: Reminder | null }): ActionInput => {
  const now = over.now ?? paris('2026-12-18T21:05:00');
  const reminder = over.reminder === undefined ? pill : over.reminder;
  return { action: 'done', claims: over.claims ?? ringOf(reminder ?? pill, now), now, tz: 'Europe/Paris', reminder, items: [box], moves: [], moveId: 'm1', ...over };
};

describe('"Fait" from a notification', () => {
  it('writes what the app writes: done, and the dose out of the stock, once', () => {
    const now = paris('2026-12-18T21:05:00');
    const res = planAction(input({ now }));
    expect(res.status).toBe('ok');
    if (res.status !== 'ok') return;
    const [rem, move, item] = res.writes;
    expect(rem).toEqual({ store: 'reminder', id: 'p', data: { ...pill, lastDone: new Date(now).toISOString(), doneLog: [new Date(now).toISOString()], answers: [{ day: '2026-12-18', at: new Date(now).toISOString(), off: -60 }] } });
    expect(move).toEqual({ store: 'move', id: 'm1', data: { id: 'm1', itemId: 'i', delta: -2, reason: 'use', at: now, reminderId: 'p', occurrence: '2026-12-18 21:00' } });
    expect(item).toEqual({ store: 'item', id: 'i', data: { ...box, qty: 8 } });
    expect(res.open).toBeUndefined();
  });

  it('is the same as the app’s own "Fait" on a phone in Paris', () => {
    process.env.TZ = 'Europe/Paris';
    try {
      const now = paris('2026-12-18T21:05:00');
      // What consumeActions.completeReminder does on the phone, with its stores.
      const { patch, use } = planDone(pill, now, now);
      const used = planUse([box], [], { id: 'm1', ...use! })!;
      const app = [{ ...pill, ...patch }, used.move, used.items[0]];
      process.env.TZ = 'UTC';
      const res = planAction(input({ now }));
      if (res.status !== 'ok') throw new Error(res.status);
      expect(res.writes.map((w) => w.data)).toEqual(app);
    } finally {
      process.env.TZ = 'UTC';
    }
  });

  it('counts the stock once: a second answer for the same ring finds it done', () => {
    const now = paris('2026-12-18T21:05:00');
    const first = planAction(input({ now }));
    if (first.status !== 'ok') throw new Error(first.status);
    const after = first.writes[0].data as Reminder;
    const moves = [first.writes[1].data as Move];
    expect(planAction(input({ now: now + 60_000, reminder: after, moves, claims: ringOf(pill, now) }))).toEqual({ status: 'already' });
  });

  it('never takes twice if the dose is already out (marked in the app, then the reminder put back)', () => {
    const now = paris('2026-12-18T21:05:00');
    const moves: Move[] = [{ id: 'old', itemId: 'i', delta: -2, reason: 'use', at: now - 60_000, reminderId: 'p', occurrence: '2026-12-18 21:00' }];
    const res = planAction(input({ now, moves }));
    if (res.status !== 'ok') throw new Error(res.status);
    expect(res.writes.map((w) => w.store)).toEqual(['reminder']);
  });

  it('a reminder without stock is just done', () => {
    const call: Reminder = { id: 'c', kind: 'custom', title: 'Appeler', time: '09:00', everyDays: 1, enabled: true };
    const now = paris('2026-12-18T09:10:00');
    const res = planAction(input({ now, reminder: call, claims: ringOf(call, now) }));
    if (res.status !== 'ok') throw new Error(res.status);
    expect(res.writes).toEqual([{ store: 'reminder', id: 'c', data: { ...call, lastDone: new Date(now).toISOString(), doneLog: [new Date(now).toISOString()], answers: [{ day: '2026-12-18', at: new Date(now).toISOString(), off: -60 }] } }]);
  });

  it('past midnight it answers yesterday’s ring, at the ring’s time, as app/due.tsx does', () => {
    const late: Reminder = { ...pill, time: '23:30', insist: true };
    const ring = paris('2026-12-18T23:30:00');
    const claims = ringOf(late, paris('2026-12-18T23:31:00'));
    const now = paris('2026-12-19T00:20:00');
    const res = planAction(input({ now, reminder: late, claims }));
    if (res.status !== 'ok') throw new Error(res.status);
    expect(res.writes[0].data).toMatchObject({ lastDone: new Date(ring).toISOString(), doneLog: [new Date(now).toISOString()] });
    expect(res.writes[1].data).toMatchObject({ occurrence: '2026-12-18 23:30', at: ring });
  });

  it('opens the page a reminder links to (the pharmacy trip)', () => {
    const trip: Reminder = { id: 't', kind: 'custom', title: 'Pharmacie', time: '17:00', everyDays: 1, enabled: true, link: '/lists/pharmacy' };
    const now = paris('2026-12-18T17:02:00');
    expect(planAction(input({ now, reminder: trip, claims: ringOf(trip, now) }))).toMatchObject({ status: 'ok', open: '/lists/pharmacy' });
    const odd = { ...trip, link: '//elsewhere.example' };
    expect(planAction(input({ now, reminder: odd, claims: ringOf(trip, now) }))).not.toHaveProperty('open');
  });

  it('a dose is never written from a notification: basal and checks are refused', () => {
    const basal: Reminder = { id: 'b', kind: 'basal', title: 'Insuline lente', time: '21:00', everyDays: 1, enabled: true };
    const check: Reminder = { ...basal, id: 'g', kind: 'check' };
    const now = paris('2026-12-18T21:05:00');
    expect(planAction(input({ now, reminder: basal, claims: ringOf(basal, now) }))).toEqual({ status: 'refused' });
    expect(planAction(input({ now, reminder: check, claims: ringOf(check, now) }))).toEqual({ status: 'refused' });
    expect(doneInPlace({ kind: 'custom', preset: CHECK_IN })).toBe(false);
  });
});

describe('"Plus tard" from a notification', () => {
  it('rings again in 30 min, like the app’s "later"', () => {
    const now = paris('2026-12-18T21:05:00');
    const res = planAction(input({ now, action: 'later' }));
    expect(res).toEqual({ status: 'ok', writes: [{ store: 'reminder', id: 'p', data: { ...pill, later: { day: '2026-12-18', until: new Date(now + NOTIFICATION_LATER_MIN * 60_000).toISOString() } } }] });
  });

  it('also for basal: only the reminder moves, nothing is logged', () => {
    const basal: Reminder = { id: 'b', kind: 'basal', title: 'Insuline lente', time: '21:00', everyDays: 1, enabled: true };
    const now = paris('2026-12-18T21:05:00');
    const res = planAction(input({ now, action: 'later', reminder: basal, claims: ringOf(basal, now) }));
    expect(res.status === 'ok' && res.writes.map((w) => w.store)).toEqual(['reminder']);
  });

  it('a basal dose already logged: nothing to put off', () => {
    const basal: Reminder = { id: 'b', kind: 'basal', title: 'Insuline lente', time: '21:00', everyDays: 1, enabled: true };
    const now = paris('2026-12-18T21:20:00');
    const entries = [{ id: 'e', at: new Date(paris('2026-12-18T21:10:00')).toISOString(), kind: 'insulin', insulin: 'basal', value: 1 } as Entry];
    expect(planAction(input({ now, action: 'later', reminder: basal, claims: ringOf(basal, paris('2026-12-18T21:05:00')), entries }))).toEqual({ status: 'already' });
  });

  it('then the next ring is a new one: the old token is for the old ring', () => {
    const now = paris('2026-12-18T21:05:00');
    const res = planAction(input({ now, action: 'later' }));
    if (res.status !== 'ok') throw new Error(res.status);
    const after = res.writes[0].data as Reminder;
    // Its ring and day are the same: "Fait" still answers it.
    expect(planAction(input({ now: now + 40 * 60_000, reminder: after, claims: ringOf(pill, now) })).status).toBe('ok');
  });
});

describe('what it refuses to touch', () => {
  it('a deleted or turned-off reminder', () => {
    const claims = ringOf(pill, paris('2026-12-18T21:05:00'));
    expect(planAction(input({ reminder: null, claims }))).toEqual({ status: 'gone' });
    expect(planAction(input({ reminder: { ...pill, enabled: false }, claims }))).toEqual({ status: 'gone' });
  });

  it('another reminder than the token’s', () => {
    const claims = ringOf(pill, paris('2026-12-18T21:05:00'));
    expect(planAction(input({ reminder: { ...pill, id: 'other' }, claims }))).toEqual({ status: 'gone' });
  });

  it('a ring already answered, skipped, or of another day', () => {
    const now = paris('2026-12-18T21:05:00');
    const claims = ringOf(pill, now);
    expect(planAction(input({ now, claims, reminder: { ...pill, lastDone: new Date(now - 60_000).toISOString() } }))).toEqual({ status: 'already' });
    expect(planAction(input({ now, claims, reminder: { ...pill, later: { day: '2026-12-18' } } }))).toEqual({ status: 'already' });
    // Yesterday's token, used today after today's ring.
    expect(planAction(input({ now: now + 86_400_000, claims }))).toEqual({ status: 'already' });
  });

  it('a reminder whose time was changed since the ring', () => {
    const now = paris('2026-12-18T21:05:00');
    const claims = ringOf(pill, now);
    expect(planAction(input({ now: paris('2026-12-18T21:40:00'), claims, reminder: { ...pill, time: '21:30' } }))).toEqual({ status: 'already' });
  });

  it('before the ring', () => {
    const claims = ringOf(pill, paris('2026-12-18T21:05:00'));
    expect(planAction(input({ now: paris('2026-12-18T20:00:00'), claims }))).toEqual({ status: 'already' });
  });
});

describe('summer time', () => {
  it('reads the ring on the Paris wall clock in July too (UTC+2)', () => {
    const summer = (iso: string) => Date.parse(`${iso}+02:00`);
    const now = summer('2026-07-10T21:05:00');
    const claims = ringOf(pill, now);
    expect(claims).toMatchObject({ d: '2026-07-10', o: '2026-07-10 21:00', t: summer('2026-07-10T21:00:00') });
    expect(planAction(input({ now, claims })).status).toBe('ok');
  });
});

describe('the push', () => {
  it('the check-in has no buttons', () => {
    const p = planPushes({ now: paris('2026-12-18T20:31:00'), tz: 'Europe/Paris', lang: 'fr', reminders: [{ ...pill, id: 'ci', preset: CHECK_IN, time: '20:30' }], entries: [], items: [] });
    expect(p).toHaveLength(1);
    expect(p[0].act).toBeUndefined();
  });

  it('a follow-up ring can be answered too', () => {
    const p = planPushes({ now: paris('2026-12-18T21:16:00'), tz: 'Europe/Paris', lang: 'fr', reminders: [{ ...pill, insist: true }], entries: [], items: [box] });
    expect(p[0]).toMatchObject({ key: 'p:2026-12-18:1', act: { occurrence: '2026-12-18 21:00', done: 'server' } });
  });
});
