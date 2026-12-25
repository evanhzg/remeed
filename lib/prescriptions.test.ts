import { describe, expect, it } from 'vitest';
import { bookDay, cleanRx, nextFill, pickBoxes, pickUp, planTrip, type Rx, tripToday } from './prescriptions';
import type { Item } from './predict';

const rx = (id: string, o: Partial<Rx> = {}): Rx => ({ id, name: id, from: '2027-01-10', fills: 6, done: 0, every: 28, items: [], ...o });
const item = (id: string, qty: number, usagePerDay?: number): Item => ({ id, name: id, icon: 'cube', unit: 'pcs', qty, minQty: 0, leadDays: 7, createdAt: Date.parse('2027-01-10T08:00:00'), type: 'supply', usagePerDay }) as Item;
const at = (day: string, hour = '10:00') => new Date(`${day}T${hour}:00`).getTime();

describe('pick-ups', () => {
  it('opens on the first day, then every N days after the latest', () => {
    const a = rx('a');
    expect(nextFill(a)).toBe('2027-01-10');
    const b = pickUp(a, '2027-01-12');
    expect(b).toMatchObject({ done: 1, last: '2027-01-12' });
    expect(nextFill(b)).toBe('2027-02-09');
  });
  it('counts calendar days across the clock change', () => {
    expect(nextFill(rx('a', { done: 1, last: '2027-03-15' }))).toBe('2027-04-12');
  });
  it('ends after the last one', () => {
    const a = pickUp(rx('a', { fills: 2, done: 1, last: '2027-01-10' }), '2027-02-07');
    expect(nextFill(a)).toBeNull();
    expect(pickUp(a, '2027-03-07')).toBe(a);
  });
});

describe('booking the next appointment', () => {
  const now = at('2027-01-05');
  it('not while several pick-ups are left', () => expect(bookDay(rx('a', { fills: 3, done: 1, last: '2027-01-01' }), now)).toBeNull());
  it('three weeks before the last one is used up', () => {
    expect(bookDay(rx('a', { fills: 2, done: 1, last: '2027-01-01' }), now)).toBe('2027-02-05'); // opens 29 Jan, lasts until 26 Feb
    expect(bookDay(rx('a', { fills: 2, done: 2, last: '2027-01-01', every: 90 }), now)).toBe('2027-03-11');
  });
  it('tomorrow when it is already time', () => expect(bookDay(rx('a', { fills: 1, done: 1, last: '2026-11-01' }), now)).toBe('2027-01-06'));
});

describe('one trip', () => {
  const now = at('2027-01-05');
  it('nothing to pick up: no trip', () => {
    expect(planTrip([], [], [], [], now)).toBeNull();
    expect(planTrip([rx('a', { fills: 1, done: 1, last: '2027-01-01' })], [], [], [], now)).toBeNull();
  });
  it('groups what opens within a week of the first, on the last day', () => {
    const t = planTrip([rx('c', { from: '2027-01-18' }), rx('b', { from: '2027-01-14' }), rx('a')], [], [], [], now)!;
    expect(t.day).toBe('2027-01-14');
    expect(t.fills.map((f) => f.rx.id)).toEqual(['a', 'b']);
  });
  it('does not wait when a covered item would run out', () => {
    const t = planTrip([rx('a', { items: ['x'] }), rx('b', { from: '2027-01-14' })], [item('x', 6, 1)], [], [], now)!;
    expect(t).toMatchObject({ day: '2027-01-10', short: [] });
    expect(t.fills.map((f) => f.rx.id)).toEqual(['a']);
  });
  it('says what runs out before anything can be picked up', () => {
    const t = planTrip([rx('a', { items: ['x'] })], [item('x', 2, 1)], [], [], now)!;
    expect(t.day).toBe('2027-01-10');
    expect(t.short.map((i) => i.id)).toEqual(['x']);
  });
  it('a late one is for today, with all that opened since', () => {
    const t = planTrip([rx('a', { from: '2026-12-01' }), rx('b', { from: '2027-01-04' }), rx('c', { from: '2027-01-06' })], [], [], [], now)!;
    expect(t.day).toBe('2027-01-05');
    expect(t.fills.map((f) => f.rx.id)).toEqual(['a', 'b']);
  });
});

describe('the push', () => {
  const list = [rx('a'), rx('b', { from: '2027-01-14' })];
  it('waits for the day of the trip, then keeps one key', () => {
    expect(tripToday(list, [], [], [], at('2027-01-10'))).toBeNull();
    expect(tripToday(list, [], [], [], at('2027-01-14'))?.key).toBe('rx:b:2027-01-14');
    expect(tripToday(list, [], [], [], at('2027-01-20'))?.key).toBe('rx:b:2027-01-14');
  });
});

describe('the synced record', () => {
  it('keeps good lines, drops broken ones', () => {
    expect(cleanRx(null)).toBeNull();
    expect(cleanRx({ list: 'x' })).toBeNull();
    expect(cleanRx({ list: [] })).toEqual([]);
    expect(cleanRx({ list: [null, { id: 'z' }, rx('a'), rx('a'), { ...rx('b'), done: 99, last: '2027-01-01', fills: 3, every: 0, items: ['i', 'i', 4] }] })).toEqual([
      rx('a'),
      rx('b', { done: 3, last: '2027-01-01', fills: 3, every: 1, items: ['i'] }),
    ]);
  });
  it('a count without its day is not trusted', () => expect(cleanRx({ list: [{ ...rx('a'), done: 2 }] })![0].done).toBe(0));
});

describe('what a pick-up may add to the stock', () => {
  const box = { size: 30 };
  const items = [{ ...item('a', 5), box }, { ...item('b', 5), box }, item('c', 5), { ...item('d', 5), box }] as Item[];
  const move = (itemId: string, at: number, boxes?: number, reason = 'restock') => ({ itemId, at, boxes, reason });
  it('proposes as many boxes as last time, else one, for the covered items only', () => {
    const { lines, rest } = pickBoxes({ items: ['a', 'b', 'c', 'gone'] }, items, [move('a', 1, 4), move('a', 3, 2), move('a', 5), move('a', 6, 9, 'correct'), move('d', 9, 7)]);
    expect(lines.map((l) => [l.item.id, l.boxes])).toEqual([['a', 2], ['b', 1]]);
    expect(rest.map((i) => i.id)).toEqual(['c']);
  });
});
