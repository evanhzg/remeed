import { describe, expect, it } from 'vitest';
import { bookDay, cleanRx, defaultUntil, editedAutoUntil, endsOn, endsSoon, isLastFill, lapsed, lastUnits, nextFill, pickBoxes, pickUp, planTrip, type Rx, tripShown, tripToday, validUntil } from './prescriptions';
import { addDays } from './reminders';
import { rxLinks } from './rxLink';
import { rxDue } from './upcoming';
import type { Item } from './predict';

const rx = (id: string, o: Partial<Rx> = {}): Rx => ({ id, name: id, from: '2027-01-10', fills: 6, done: 0, every: 28, items: [], ...o });
const item = (id: string, qty: number, usagePerDay?: number): Item => ({ id, name: id, icon: 'cube', unit: 'pcs', qty, minQty: 0, leadDays: 7, createdAt: Date.parse('2027-01-10T08:00:00'), type: 'supply', usagePerDay }) as Item;
const at = (day: string, hour = '10:00') => new Date(`${day}T${hour}:00`).getTime();

describe('pick-ups', () => {
  it('opens on the first day, then every N days after the latest', () => {
    const a = rx('a');
    expect(nextFill(a, '2027-01-05')).toBe('2027-01-10');
    const b = pickUp(a, '2027-01-12');
    expect(b).toMatchObject({ done: 1, last: '2027-01-12' });
    expect(nextFill(b, '2027-01-12')).toBe('2027-02-09');
  });
  it('counts calendar days across the clock change', () => {
    expect(nextFill(rx('a', { done: 1, last: '2027-03-15' }), '2027-03-15')).toBe('2027-04-12');
  });
  it('ends after the last one', () => {
    const a = pickUp(rx('a', { fills: 2, done: 1, last: '2027-01-10' }), '2027-02-07');
    expect(nextFill(a, '2027-02-07')).toBeNull();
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

// R030 (B10-10): dated 10 January 2025, 1 of 6 fills done, seen in December 2026.
describe('validity', () => {
  const old = rx('old', { from: '2025-01-10', done: 1, last: '2025-01-10' });
  it('is a year from the first pick-up unless said otherwise', () => {
    expect(validUntil(old)).toBe('2026-01-10');
    expect(validUntil(rx('a', { until: '2027-04-01' }))).toBe('2027-04-01');
    expect(defaultUntil('2028-02-29')).toBe('2029-02-28');
  });
  it('proposes no pick-up once over', () => {
    expect(lapsed(old, '2026-12-25')).toBe(true);
    expect(nextFill(old, '2026-12-25')).toBeNull();
    expect(planTrip([old], [], [], [], at('2026-12-25'))).toBeNull();
    expect(tripToday([old], [], [], [], at('2026-12-25'))).toBeNull();
  });
  it('nor one that would open after its last day', () => {
    const a = rx('a', { done: 1, last: '2027-01-05', until: '2027-01-31' });
    expect(nextFill(a, '2027-01-06')).toBeNull();
    expect(isLastFill(rx('a', { until: '2027-01-31' }), '2027-01-10')).toBe(true);
  });
  it('a grouped trip does not wait past a last day', () => {
    const t = planTrip([rx('a', { until: '2027-01-12' }), rx('b', { from: '2027-01-14' })], [], [], [], at('2027-01-05'))!;
    expect(t.fills.map((f) => f.rx.id)).toEqual(['a']);
    expect(t.day).toBe('2027-01-10');
  });
  it('warns a month before, and then offers the doctor', () => {
    const a = rx('a', { until: '2027-03-01' });
    expect(endsSoon(a, '2027-01-05')).toBe(false);
    expect(endsSoon(a, '2027-01-30')).toBe(true);
    expect(bookDay(a, at('2027-01-05'))).toBeNull();
    expect(bookDay(a, at('2027-01-30'))).toBe('2027-02-08');
  });
  it('ends with its supply or its validity, the earlier', () => {
    expect(endsOn(rx('a', { fills: 3 }), '2027-01-05')).toBe('2027-04-04');
    // Three not picked up, past the day they would have run out: the validity is what ends it.
    expect(endsOn(rx('a', { fills: 3 }), '2027-05-01')).toBe('2028-01-10');
    expect(endsOn(rx('a', { until: '2027-02-01' }), '2027-01-05')).toBe('2027-02-01');
  });
});

// R097 (B10-11).
describe('notice before a pick-up', () => {
  const list = [rx('a', { from: '2027-01-20', lead: 10 })];
  it('is on Today that early, a week ahead when not asked', () => {
    const now = at('2027-01-10');
    expect(tripShown(planTrip(list, [], [], [], now)!, now)).toBe(true);
    expect(tripShown(planTrip([rx('a', { from: '2027-01-20' })], [], [], [], now)!, now)).toBe(false);
  });
  it('pushes once ahead and once on the day', () => {
    expect(tripToday(list, [], [], [], at('2027-01-09'))).toBeNull();
    expect(tripToday(list, [], [], [], at('2027-01-10'))?.key).toBe('rx:a:2027-01-20:ahead');
    expect(tripToday(list, [], [], [], at('2027-01-20'))?.key).toBe('rx:a:2027-01-20');
  });
  it('is kept in the synced record, with the validity', () => {
    const a = rx('a', { lead: 3, until: '2027-06-01' });
    expect(cleanRx({ list: [a] })).toEqual([a]);
    expect(cleanRx({ list: [{ ...a, lead: 'x', until: 'soon' }] })).toEqual([rx('a')]);
  });
});

// R076 (B2-11, B10-12): one end date, the record's.
describe('the medicines a prescription covers', () => {
  const med = (id: string, details = {}) => ({ ...item(id, 5), type: 'medication', details }) as Item;
  const list = [rx('a', { fills: 3, items: ['m'], by: 'Dr A' })];
  it('take its end and author, whatever was typed on them', () => {
    expect(rxLinks([med('m', { rxEnd: '2027-01-22', prescriber: 'Dr B' }), med('other', { rxEnd: '2027-02-02' })], list, '2027-01-05')).toEqual([{ id: 'm', details: { rxEnd: '2027-01-22', prescriber: 'Dr B', recordEnd: '2027-04-04' } }]);
    expect(rxLinks([med('m', { recordEnd: '2027-04-04' })], list, '2027-01-05')).toEqual([]);
  });
  // F-4: a typed date is never lost.
  it('give the typed date back with the record or the link gone', () => {
    const covered = med('m', { rxEnd: '2027-03-01', recordEnd: '2027-04-04' });
    const [freed] = rxLinks([covered], [], '2027-01-05');
    expect(freed.details).toMatchObject({ rxEnd: '2027-03-01', recordEnd: undefined });
    expect(rxDue(covered, at('2027-03-25'))?.rxEnd).toBe('2027-04-04');
    expect(rxDue({ ...covered, details: freed.details }, at('2027-02-25'))?.rxEnd).toBe('2027-03-01');
  });
});

describe('the quantity asked for without a box size', () => {
  it('starts from the last time, else empty', () => {
    const moves = [{ itemId: 'a', reason: 'restock', delta: 28, at: 1 }, { itemId: 'a', reason: 'restock', delta: 14, at: 2 }, { itemId: 'a', reason: 'use', delta: -1, at: 3 }];
    expect(lastUnits('a', moves)).toBe('14');
    expect(lastUnits('b', moves)).toBe('');
  });
});

// Review of #126.
describe('pick-ups typed in after the fact', () => {
  // F-1: added on 25 December 2026, last pick-up 10 January 2025; `from` is the entry day.
  const typed = rx('old', { from: '2026-12-25', done: 1, last: '2025-01-10' });
  it('count the validity from the earliest pick-up known', () => {
    expect(validUntil(typed)).toBe('2026-01-10');
    expect(nextFill(typed, '2026-12-25')).toBeNull();
    expect(validUntil(rx('a', { from: '2027-01-05', done: 3, last: '2027-01-05', every: 30 }))).toBe('2027-11-06');
  });
});

describe('an overdue pick-up', () => {
  // F-3: weekly, one left, opened on 1 February.
  const weekly = rx('w', { fills: 4, done: 3, last: '2027-01-25', every: 7 });
  it('does not move the end a day each day', () => {
    expect(['2027-02-01', '2027-02-02', '2027-02-08'].map((d) => endsOn(weekly, d))).toEqual(['2027-02-08', '2027-02-08', '2027-02-08']);
    expect(['2027-02-09', '2027-03-20'].map((d) => endsOn(weekly, d))).toEqual(['2028-01-10', '2028-01-10']);
  });
});

// F-8.
describe('a short notice', () => {
  it('never shows the trip later than a week ahead', () => {
    const now = at('2027-01-05');
    for (const lead of [0, 3]) expect(tripShown(planTrip([rx('a', { lead })], [], [], [], now)!, now)).toBe(true);
  });
});

// Re-review of #126, F-9.
describe('the validity stays put', () => {
  it('whatever the pick-ups, taken early or not', () => {
    let a = rx('a', { from: '2027-01-10', every: 30, fills: 13 });
    let day = '2027-01-10';
    for (let i = 0; i < 12; i++) {
      a = pickUp(a, day);
      expect(validUntil(a)).toBe('2028-01-10');
      day = addDays(Date.parse(`${day}T12:00:00`), 28);
    }
  });
  it('also for a record stored before it was written down', () => {
    // As main stored it: picked up every 28 days of 30.
    expect(validUntil(rx('a', { from: '2027-01-10', every: 30, done: 4, last: '2027-04-04' }))).toBe('2028-01-10');
  });
  it('is never before the latest pick-up when they span over a year', () => {
    expect(validUntil(rx('a', { from: '2027-06-01', every: 90, done: 6, fills: 8, last: '2027-06-01' }))).toBe('2027-06-01');
  });
});

// Third review of #126, F-11.
describe('a validity written by a pick-up', () => {
  it('is kept apart from a typed one, in the synced record too', () => {
    const a = pickUp(rx('a'), '2027-01-10');
    expect(a.until).toBeUndefined();
    expect(a.autoUntil).toBe('2028-01-10');
    expect(cleanRx({ list: [a] })).toEqual([a]);
    expect(pickUp(rx('b', { until: '2027-06-01' }), '2027-01-10')).not.toHaveProperty('autoUntil');
  });
});

// Fourth review of #126, F-13: typed on 10 January with 3 done, then one picked up.
describe('editing a record counted back from its pick-ups', () => {
  const was = pickUp(rx('a', { from: '2027-01-10', done: 3, last: '2027-01-05' }), '2027-02-02');
  const now = { from: was.from, done: was.done, last: was.last, every: was.every };
  it('counts back again from an added pick-up or a corrected date', () => {
    expect(was.autoUntil).toBe('2027-11-10');
    expect(editedAutoUntil(was, { ...now, done: 5, last: '2027-03-02' })).toBe('2027-11-10');
    expect(editedAutoUntil(was, { ...now, last: '2027-02-03' })).toBe('2027-11-11');
    expect(editedAutoUntil(was, now)).toBe('2027-11-10');
  });
  it('starts over with a new first date', () => {
    expect(editedAutoUntil(was, { ...now, from: '2027-07-10' })).toBeUndefined();
  });
  it('starts over when nothing is done any more', () => {
    expect(editedAutoUntil(was, { ...now, done: 0, last: undefined })).toBeUndefined();
  });
});
