import { describe, expect, it } from 'vitest';
import { applyUse, doseToUnits, intakeUses, linkIntakes, occurrenceKey, occurrenceOf, planUndo, planUse, staleIntakeDays, todaysIntakes, tripItems } from './consume';
import { intakeReminders, posologyUsage } from './itemTypes';
import { listKindFor, restockBoxes, restockQty } from './lists';
import type { Item } from './predict';
import type { Reminder } from './reminders';
import type { Move } from './store';

const DAY = 86_400_000;
const item = (p: Partial<Item> = {}): Item => ({ id: 'i', name: 'Doliprane', icon: 'medical', unit: 'comprimés', qty: 10, minQty: 2, leadDays: 5, createdAt: 0, type: 'medication', ...p });
const rem = (p: Partial<Reminder> = {}): Reminder => ({ id: 'r', kind: 'custom', title: 'Doliprane', time: '08:00', everyDays: 1, nextDue: '2027-01-10', enabled: true, itemId: 'i', uses: 1, ...p });
const at = (iso: string) => new Date(iso).getTime(); // local time

describe('dose → stock units', () => {
  it('same unit counts as is, in any spelling', () => {
    expect(doseToUnits({ dose: 1, doseUnit: 'comprimé' }, 'comprimés')).toBe(1);
    expect(doseToUnits({ dose: 2, doseUnit: 'cp' }, 'comprimés')).toBe(2);
  });
  it('mg of a 1000 mg pill is a fraction', () => {
    expect(doseToUnits({ dose: 500, doseUnit: 'mg', strength: 1000 }, 'comprimés')).toBe(0.5);
    expect(doseToUnits({ dose: 1000, doseUnit: 'mg', strength: 300 }, 'pills')).toBe(3.333);
  });
  it('an unknown conversion falls back to 1 and says so', () => {
    expect(doseToUnits({ dose: 500, doseUnit: 'mg' }, 'comprimés')).toBeNull();
    expect(intakeUses({ dose: 500, doseUnit: 'mg' }, 'comprimés')).toEqual({ uses: 1, exact: false });
    expect(intakeUses({ dose: 500, doseUnit: 'mg', strength: 1000 }, 'comprimés')).toEqual({ uses: 0.5, exact: true });
  });
  it('days left follow the converted dose', () => {
    expect(posologyUsage({ dose: 500, doseUnit: 'mg', strength: 1000, times: ['08:00', '20:00'] }, 'comprimés', 0)).toBe(1);
  });
  it('intake reminders carry the item and the dose in stock units', () => {
    const [r] = intakeReminders({ id: 'i', name: 'Doliprane', unit: 'comprimés' }, { dose: 500, doseUnit: 'mg', strength: 1000, times: ['08:00'] }, [], at('2027-01-10T07:00'), 0);
    expect(r).toMatchObject({ itemId: 'i', uses: 0.5, preset: 'med:i:08:00' });
  });
  it('old intake reminders are linked from the item details', () => {
    const old = { id: 'r', kind: 'custom', title: 'x', time: '08:00', enabled: true, preset: 'med:i:08:00' } as Reminder;
    const [linked] = linkIntakes([old], [item({ details: { dose: 2, doseUnit: 'comprimé' } })]);
    expect(linked).toMatchObject({ itemId: 'i', uses: 2 });
    expect(linkIntakes([old], [])[0]).toBe(old);
    expect(linkIntakes([linked], [item()])[0]).toBe(linked);
  });
});

describe('occurrences', () => {
  it('names a local occurrence', () => {
    expect(occurrenceKey(at('2027-01-10T08:00'))).toBe('2027-01-10 08:00');
  });
  it('a routine across midnight is a new occurrence the next day, the same one all day', () => {
    const r = rem();
    expect(occurrenceKey(occurrenceOf(r, at('2027-01-10T23:59'))!)).toBe('2027-01-10 08:00');
    expect(occurrenceKey(occurrenceOf(r, at('2027-01-11T00:01'))!)).toBe('2027-01-11 08:00');
    expect(occurrenceKey(occurrenceOf(r, at('2027-01-11T07:00'))!)).toBe('2027-01-11 08:00');
  });
  it('keeps the wall-clock time over a DST change', () => {
    const r = rem({ time: '08:30', nextDue: '2027-03-20' });
    for (const day of ['2027-03-27', '2027-03-28', '2027-03-29']) expect(occurrenceKey(occurrenceOf(r, at(`${day}T12:00`))!)).toBe(`${day} 08:30`);
  });
});

describe('once per occurrence, undo, floor', () => {
  const use = (items: Item[], moves: Move[], p: Partial<Parameters<typeof planUse>[2]> = {}) =>
    planUse(items, moves, { id: 'm1', itemId: 'i', uses: 1, reminderId: 'r', occurrence: '2027-01-10 08:00', at: 1, ...p });

  it('takes the dose and records the move', () => {
    const p = use([item()], [])!;
    expect(p.items[0].qty).toBe(9);
    expect(p.moves[0]).toMatchObject({ delta: -1, reason: 'use', reminderId: 'r', occurrence: '2027-01-10 08:00' });
  });
  it('a double tap counts once', () => {
    const first = use([item()], [])!;
    expect(use(first.items, first.moves, { id: 'm2' })).toBeNull();
    expect(use(first.items, first.moves, { id: 'm2', occurrence: '2027-01-11 08:00' })!.items[0].qty).toBe(8);
  });
  it('undo deletes the move and gives the dose back', () => {
    const first = use([item()], [])!;
    const back = planUndo(first.items, first.moves, { reminderId: 'r', occurrence: '2027-01-10 08:00' })!;
    expect(back.items[0].qty).toBe(10);
    expect(back.moves).toEqual([]);
    expect(planUndo(back.items, back.moves, { id: 'm1' })).toBeNull();
    expect(use(back.items, back.moves, { id: 'm3' })).not.toBeNull();
  });
  it('the stock never goes below 0, and undo gives back only what was taken', () => {
    expect(applyUse(0.5, 1)).toEqual({ qty: 0, short: 0.5 });
    const p = use([item({ qty: 0.5 })], [])!;
    expect(p.items[0].qty).toBe(0);
    expect(p.move).toMatchObject({ delta: -1, short: 0.5 });
    expect(planUndo(p.items, p.moves, { id: 'm1' })!.items[0].qty).toBe(0.5);
  });
  it('fractions do not drift', () => {
    let s = { items: [item({ qty: 1 })], moves: [] as Move[] };
    for (let k = 0; k < 3; k++) s = use(s.items, s.moves, { id: `m${k}`, uses: 0.1, occurrence: `d${k}` })!;
    expect(s.items[0].qty).toBe(0.7);
  });
  it('an item that is gone takes nothing', () => {
    expect(use([], [])).toBeNull();
  });
});

describe('item screen', () => {
  const noon = at('2027-01-10T12:00');
  it('shows taken, late and due intakes of today', () => {
    const rs = [rem({ id: 'a', time: '08:00' }), rem({ id: 'b', time: '10:00' }), rem({ id: 'c', time: '20:00' })];
    const moves = [{ id: 'm', itemId: 'i', delta: -1, reason: 'use', at: 1, reminderId: 'a', occurrence: '2027-01-10 08:00' } as Move];
    expect(todaysIntakes(rs, moves, 'i', noon).map((k) => [k.time, k.state])).toEqual([['08:00', 'taken'], ['10:00', 'late'], ['20:00', 'due']]);
  });
  it('warns after 3 days without a ticked intake, never with none or a finished treatment', () => {
    const now = at('2027-01-10T12:00');
    const last = (daysAgo: number) => [{ id: 'm', itemId: 'i', delta: -1, reason: 'use', at: now - daysAgo * DAY, reminderId: 'r', occurrence: 'x' } as Move];
    expect(staleIntakeDays(item(), [rem()], last(1), now)).toBeNull();
    expect(staleIntakeDays(item(), [rem()], last(3), now)).toBe(3);
    expect(staleIntakeDays(item(), [], last(9), now)).toBeNull();
    expect(staleIntakeDays(item({ details: { endDate: '2027-01-01' } }), [rem()], last(9), now)).toBeNull();
    expect(staleIntakeDays(item({ createdAt: now - DAY }), [rem()], [], now)).toBeNull();
  });
});

describe('lists', () => {
  it('sends medical items to the pharmacy, the rest to the groceries', () => {
    for (const t of ['medication', 'insulin', 'sensor', 'pumpSite', 'supply']) expect(listKindFor(t)).toBe('pharmacy');
    expect(listKindFor('other')).toBe('groceries');
  });
  it('restocks boxes as boxes × size, once counted in units otherwise', () => {
    const box = { size: 30 };
    expect(restockQty({ qty: 2, unit: 'boîtes' }, 'comprimés', box)).toBe(60);
    expect(restockBoxes({ qty: 2, unit: 'boîtes' }, box)).toBe(2);
    expect(restockQty({ qty: 2, unit: 'étuis' }, 'comprimés', { size: 5, label: 'étui' })).toBe(10);
    expect(restockQty({ qty: 2, unit: 'boîtes' }, 'comprimés')).toBe(1);
    expect(restockQty({ qty: 12 }, 'comprimés', box)).toBe(12);
    expect(restockBoxes({ qty: 12 }, box)).toBeUndefined();
  });
  it('the pharmacy trip lists low items and prescriptions to renew, pharmacy items only', () => {
    const now = at('2027-01-10T12:00');
    const low = item({ id: 'a', qty: 1 });
    const rx = item({ id: 'b', qty: 50, details: { rxEnd: '2027-01-15' } });
    const fine = item({ id: 'c', qty: 50 });
    const food = item({ id: 'd', name: 'Lait', type: 'other', qty: 0 });
    expect(tripItems([low, rx, fine, food], [], [], now).map((l) => [l.item.id, l.why])).toEqual([['a', 'low'], ['b', 'rx']]);
  });
});
