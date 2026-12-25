// The push function runs in UTC; so do these tests.
process.env.TZ = 'UTC';
import { describe, expect, it } from 'vitest';
import type { Item } from './predict';
import type { Rx } from './prescriptions';
import { planRxPushes } from './rxPush';

const rx = (id: string, o: Partial<Rx> = {}): Rx => ({ id, name: id, from: '2027-01-10', fills: 6, done: 0, every: 28, items: [], ...o });
// The function runs in UTC and moves now to the phone's clock: here both are the machine's own.
const utc = (list: Rx[] | null, at: string) => planRxPushes({ now: new Date(at).getTime(), tz: 'UTC', lang: 'fr', list, items: [], entries: [] });

describe('the trip push', () => {
  it('nothing without a prescription, before its day or at night', () => {
    expect(utc(null, '2027-01-10T10:00:00')).toEqual([]);
    expect(utc([rx('Asthme')], '2027-01-09T10:00:00')).toEqual([]);
    expect(utc([rx('Asthme')], '2027-01-10T07:00:00')).toEqual([]);
    expect(utc([rx('Asthme')], '2027-01-10T22:00:00')).toEqual([]);
  });
  it('one prescription: which pick-up it is', () => {
    expect(utc([rx('Asthme')], '2027-01-10T10:00:00')).toEqual([{ key: 'rx:Asthme:2027-01-10', title: 'Passage à la pharmacie', body: "Asthme : délivrance 1 sur 6 possible dès aujourd’hui.", url: '/prescriptions' }]);
  });
  it("counts an item's days on the phone's clock, as its moves", () => {
    // Counted at 00:30 on the 6th in Paris, still the 5th in UTC.
    const m: Item = { id: 'm', name: 'M', icon: 'cube', unit: 'u', qty: 7, minQty: 0, leadDays: 2, createdAt: 1, countedAt: Date.parse('2027-01-05T23:30:00Z'), usagePerDay: 1, type: 'other' };
    const list = [rx('A', { from: '2027-01-12', items: ['m'] }), rx('B', { from: '2027-01-13', items: ['m'] })];
    // One left: it lasts to the 13th, so both are picked up then.
    expect(planRxPushes({ now: Date.parse('2027-01-12T10:00:00Z'), tz: 'Europe/Paris', lang: 'fr', list, items: [m], entries: [] })).toEqual([]);
  });
  it('several: one push, and it says when one is the last', () => {
    const p = utc([rx('A'), rx('B', { from: '2027-01-12', fills: 1 })], '2027-01-12T10:00:00');
    expect(p).toHaveLength(1);
    expect(p[0].body).toBe("À récupérer en un seul passage : A, B. C’est la dernière : pensez au prochain rendez-vous.");
  });
});

// R097: asked to be told ten days before.
describe('notice before the day', () => {
  it('says from which day', () => {
    const p = utc([rx('Asthme', { from: '2027-01-20', lead: 10 })], '2027-01-10T10:00:00');
    expect(p[0]).toMatchObject({ key: 'rx:Asthme:2027-01-20:ahead', body: 'Asthme : délivrance 1 sur 6 possible dès le 20/01.' });
  });
});
