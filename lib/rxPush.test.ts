import { describe, expect, it } from 'vitest';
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
    expect(utc([rx('Asthme')], '2027-01-10T10:00:00')).toEqual([{ key: 'rx:Asthme:2027-01-10', title: 'Passage à la pharmacie', body: "Asthme : délivrance 1 sur 6 possible dès aujourd'hui.", url: '/prescriptions' }]);
  });
  it('several: one push, and it says when one is the last', () => {
    const p = utc([rx('A'), rx('B', { from: '2027-01-12', fills: 1 })], '2027-01-12T10:00:00');
    expect(p).toHaveLength(1);
    expect(p[0].body).toBe("À récupérer en un seul passage : A, B. C'est la dernière : pensez au prochain rendez-vous.");
  });
});
