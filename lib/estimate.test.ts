// What is probably left, and what ranks first: the testers' steps as data.

import { describe, expect, it } from 'vitest';
import { dropChanges } from './changes';
import { resolveItem, seeing, usageFromNow } from './itemTypes';
import { DAY_MS, estimateQty, type Item, sortByUrgency, status, type StockMove } from './predict';
import { hash, mergeItem, planPull, type Row } from './syncCore';
import type { Move } from './store';

const NOW = new Date('2026-12-24T12:00:00').getTime();
const ago = (days: number) => NOW - days * DAY_MS;
const item = (o: Partial<Item>): Item => ({ id: 'x', name: 'x', icon: 'cube', unit: 'u', qty: 30, minQty: 0, leadDays: 7, createdAt: NOW, type: 'other', ...o });
const move = (daysAgo: number, delta: number, reason = delta < 0 ? 'use' : 'restock', short?: number): Move => ({ id: `${daysAgo}:${delta}`, itemId: 'x', delta, reason: reason as Move['reason'], at: ago(daysAgo), ...(short ? { short } : {}) });
const left = (i: Item, moves: StockMove[] = [], usage = 1) => estimateQty(i, usage, moves, NOW);

describe('days left counts down from the last count (R007)', () => {
  it('nappies counted 12 days ago, never touched, are not still 9 days away', () => {
    const nappies = item({ qty: 84, usagePerDay: 9, createdAt: ago(12) });
    expect(status(resolveItem(nappies, [], [], NOW), NOW)).toMatchObject({ level: 'now', daysLeft: 0 });
  });

  it('the run-out day stays put as days pass', () => {
    const pills = item({ usagePerDay: 1 });
    const runOut = (now: number) => status(resolveItem(pills, [], [], now), now).runOutAt;
    expect(runOut(NOW + 12 * DAY_MS)).toBe(runOut(NOW));
  });

  it('takes nothing on the day of the count', () => expect(left(item({ createdAt: NOW - 3_600_000 }))).toBe(30));

  it('does not take a ticked dose twice', () => {
    // 3 days, all 3 doses ticked: 27 recorded, 27 expected.
    expect(left(item({ qty: 27, createdAt: ago(3) }), [move(2.5, -1), move(1.5, -1), move(0.5, -1)])).toBe(27);
    // Only one of them ticked: still 27.
    expect(left(item({ qty: 29, createdAt: ago(3) }), [move(2.5, -1)])).toBe(27);
    // More recorded than the usual use: the record wins.
    expect(left(item({ qty: 20, createdAt: ago(3) }), [move(1, -10)])).toBe(20);
  });

  it('counts a box bought after running out whole', () => {
    // 10 counted 40 days ago, 30 bought 5 days ago: 30 less 5 days, not 0.
    expect(left(item({ qty: 40, createdAt: ago(40) }), [move(5, 30)])).toBe(25);
  });

  it('starts again from a correction, whoever made it', () => {
    expect(left(item({ qty: 12, createdAt: ago(200) }), [move(2, -18, 'correct')])).toBe(10);
    expect(left(item({ qty: 12, createdAt: ago(200), countedAt: ago(1) }))).toBe(11);
  });

  it('gives back only what a use really took', () => expect(left(item({ qty: 5, createdAt: ago(0.5) }), [move(0.1, -3, 'use', 2)])).toBe(5));

  it('stops at the end of a treatment', () => {
    const course = item({ type: 'medication', qty: 30, usagePerDay: 1, createdAt: ago(20), details: { endDate: '2026-12-09' } });
    expect(resolveItem(course, [], [], NOW).qty).toBe(25);
  });

  it('leaves the stored item, spares and what has no daily use alone', () => {
    const pills = item({ usagePerDay: 1, createdAt: ago(3) });
    const seen = resolveItem(pills, [], [], NOW);
    expect([pills.qty, seen.qty, seen.estimate?.stored]).toEqual([30, 27, 30]);
    expect(resolveItem(seen, [], [], NOW)).toBe(seen);
    const spares = item({ changeEveryDays: 10, createdAt: ago(30) });
    expect(resolveItem(spares, [], [], NOW)).toBe(spares);
    const cream = item({ createdAt: ago(30) });
    expect(resolveItem(cream, [], [], NOW)).toBe(cream);
  });

  it('an undone recount gives back the date it replaced', () => {
    const counted = item({ qty: 12, countedAt: NOW });
    const m: Move = { id: 'c', itemId: 'x', delta: -18, reason: 'correct', at: NOW, was: { countedAt: ago(9) } };
    expect(dropChanges([counted], [m], ['c']).items[0]).toMatchObject({ qty: 30, countedAt: ago(9) });
  });

  it('a recount taken back is not restored by the server echo of it', () => {
    const counted = { qty: 30, countedAt: 9 };
    expect(mergeItem(counted, { qty: 12, countedAt: 1 }, counted)).toMatchObject({ qty: 12, countedAt: 1 });
    expect(mergeItem(counted, { qty: 12 }, counted)).toEqual({ qty: 12 });
  });

  it('two counts are not added up: the later one stands', () => {
    const base = { qty: 30, countedAt: 1 };
    expect(mergeItem(base, { qty: 20, countedAt: 5 }, { qty: 22, countedAt: 9 })).toMatchObject({ qty: 22, countedAt: 9 });
    expect(mergeItem(base, { qty: 22, countedAt: 9 }, { qty: 20, countedAt: 5 })).toMatchObject({ qty: 22, countedAt: 9 });
  });

  it('a daily use added long after the count applies from now', () => {
    const old = item({ qty: 50, createdAt: ago(180) });
    const added = usageFromNow(old, { usagePerDay: 4 }, [], [], NOW);
    expect(resolveItem({ ...old, ...added }, [], [], NOW).qty).toBe(50);
    // Changed: what was probably left is the count the new use starts from.
    const used = item({ qty: 50, countedAt: ago(10), usagePerDay: 1 });
    expect(usageFromNow(used, { usagePerDay: 4 }, [], [], NOW)).toMatchObject({ qty: 40, countedAt: NOW });
    expect(usageFromNow(used, { name: 'y' }, [], [], NOW)).toEqual({ name: 'y' });
  });

  it('a finished treatment taken up again does not count the time in between', () => {
    const day = (ts: number) => new Date(ts).toLocaleDateString('sv-SE');
    const med = item({ type: 'medication', qty: 100, createdAt: ago(120), usagePerDay: 2, details: { endDate: day(ago(85)) } });
    const before = resolveItem(med, [], [], NOW).qty;
    expect(before).toBeGreaterThan(0);
    const renewed = usageFromNow(med, { details: { endDate: day(NOW + 30 * DAY_MS) } }, [], [], NOW);
    expect(renewed).toMatchObject({ qty: before, countedAt: NOW });
    expect(resolveItem({ ...med, ...renewed }, [], [], NOW).qty).toBe(before);
  });

  it("a member's recount, seen only as its move, is not added to the owner's", () => {
    const was = { id: 'x', qty: 30, countedAt: 1 };
    const mine = { id: 'x', qty: 20, countedAt: 5 };
    const rows: Row[] = [
      { store: 'item', id: 'x', data: { ...was, qty: 22 }, deleted: false, updated_at: 'b' },
      { store: 'move', id: 'm', data: { id: 'm', itemId: 'x', delta: -8, reason: 'correct', at: 9 }, deleted: false, updated_at: 'b' },
    ];
    const { changes } = planPull({ 'item/x': mine }, { 'item/x': hash(was) }, rows, { 'item/x': { data: was, at: 'a' } });
    expect(changes.find((c) => c.store === 'item')?.value).toMatchObject({ qty: 22, countedAt: 9 });
    // The item already says a later count than that move: it is not moved back.
    const later = [{ ...rows[0], data: { ...was, qty: 25, countedAt: 12 } }, rows[1]];
    const again = planPull({ 'item/x': mine }, { 'item/x': hash(was) }, later, { 'item/x': { data: was, at: 'a' } });
    expect(again.changes.find((c) => c.store === 'item')?.value).toMatchObject({ qty: 25, countedAt: 12 });
  });

  it('takes no daily use before the start of a history cut at its cap', () => {
    const cut = Array.from({ length: 1000 }, (_, i) => ({ itemId: 'other', reason: 'use', delta: -1, at: ago(100) + i }));
    expect(left(item({ qty: 200, createdAt: ago(300) }), cut)).toBe(100);
    expect(left(item({ qty: 400, createdAt: ago(300) }), cut.slice(1))).toBe(100);
  });

  it('two counts of the same item keep the later date', () => {
    const base = { qty: 30, countedAt: 1 };
    expect(mergeItem(base, { qty: 20, countedAt: 5 }, { qty: 30, countedAt: 9 })).toMatchObject({ qty: 30, countedAt: 9 });
  });
});

describe('what is expired or nearly out comes first (R016)', () => {
  it('an insulin past its days ranks above a sensor due tomorrow, then 3 days of tablets', () => {
    const items = [
      item({ id: 'sensor', type: 'sensor', qty: 3, changeEveryDays: 10, lastChangedAt: ago(9) }),
      item({ id: 'med', type: 'medication', unit: 'comprimé', qty: 6, details: { dose: 1, doseUnit: 'comprimé', times: ['08:00', '20:00'] } }),
      item({ id: 'pen', type: 'insulin', unit: 'pens', qty: 3, details: { openedAt: ago(40) } }),
    ];
    const see = seeing([], [], NOW);
    expect(sortByUrgency(items, NOW, see).map((i) => i.id)).toEqual(['pen', 'sensor', 'med']);
    expect(status(see(items[2]), NOW)).toMatchObject({ level: 'now', reason: 'expiry' });
    expect(status(see(items[1]), NOW)).toMatchObject({ level: 'soon', reason: 'runout', daysLeft: 3 });
  });
});

describe('spares of what is changed every N days (R102)', () => {
  it('last 42 days, cover 56, and say when to order', () => {
    const libre = item({ type: 'sensor', qty: 3, changeEveryDays: 14, lastChangedAt: NOW, leadDays: 7 });
    const s = status(libre, NOW);
    expect(s).toMatchObject({ spareDays: 42, daysLeft: 56, reorderAt: NOW + 49 * DAY_MS });
  });
});
