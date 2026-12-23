import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { guestMay, sectionOf } from './nav';
import { atHome, cleanPouches, expirySoon, firstDay, followPouch, linesOf, MAX_LINES, MAX_POUCHES, mostIn, planReminders, type Pouch, putBack, shift, shownPouches, suggested, takeOne } from './pouches';
import type { Item } from './predict';
import type { Reminder } from './reminders';
import { hash, keyOf, planPull, planPush } from './syncCore';

const before = process.env.TZ;
beforeAll(() => void (process.env.TZ = 'Europe/Paris'));
afterAll(() => {
  if (before === undefined) delete process.env.TZ;
  else process.env.TZ = before;
});

const item = (id: string, qty: number, extra: Partial<Item> = {}): Item => ({ id, name: id, icon: 'cube', unit: 'u', qty, minQty: 1, leadDays: 7, createdAt: 1, type: 'other', ...extra });
const pouch = (id: string, lines: Pouch['lines'], extra: Partial<Pouch> = {}): Pouch => ({ id, name: `Trousse ${id}`, lines, createdAt: 1, updatedAt: 1, ...extra });
const line = (itemId: string, want: number, have: number) => ({ itemId, name: itemId, want, have });
const free = (name: string, want: number, have: number) => ({ name, want, have });
const have = (list: Pouch[] | null, id: string) => list!.find((p) => p.id === id)!.lines.map((l) => l.have);
const title = (n: string) => `Compléter : ${n}`;
const NOW = Date.parse('2027-01-12T10:00:00+01:00');

describe('what is in the pouches', () => {
  it('leaves at home what no pouch holds', () => {
    const pouches = [pouch('a', [line('set', 2, 2)]), pouch('b', [line('set', 1, 1)])];
    expect(atHome(pouches, [item('set', 9)], 'set')).toBe(6);
    expect(atHome(pouches, [], 'set')).toBe(0);
    expect(mostIn(pouches, [item('set', 9)], 'set', 'a')).toBe(8);
  });

  it('never shows more than the stock has: the first pouches keep theirs', () => {
    const pouches = [pouch('a', [line('set', 2, 2)]), pouch('b', [line('set', 2, 2)])];
    const shown = shownPouches(pouches, [item('set', 3)]);
    expect([have(shown, 'a'), have(shown, 'b')]).toEqual([[2], [1]]);
    expect(have(shownPouches(pouches, [item('set', 0)]), 'a')).toEqual([0]);
    // Half a tablet isn't one to carry.
    expect(have(shownPouches(pouches, [item('set', 1.5)]), 'a')).toEqual([1]);
    expect(atHome(pouches, [item('set', 4.5)], 'set')).toBe(0.5);
    // Only shown so: nothing was written.
    expect(have(pouches, 'b')).toEqual([2]);
  });

  it('keeps counting a line whose item was deleted, and what is not from the stock', () => {
    const pouches = [pouch('a', [line('old', 2, 1), free('Sucre', 1, 0)])];
    const [old, sugar] = linesOf(pouches, [], 'a');
    expect(old).toMatchObject({ gone: true, home: null, missing: 1, can: 1 });
    expect(sugar).toMatchObject({ gone: false, home: null, missing: 1, can: 1 });
    expect(have(putBack(pouches, [], 'a', NOW).pouches, 'a')).toEqual([2, 1]);
  });
});

describe('taking out and putting back', () => {
  it('takes one, never below none', () => {
    const pouches = [pouch('a', [line('set', 2, 1)])];
    const next = takeOne(pouches, [item('set', 5)], 'a', 'item:set', NOW)!;
    expect(have(next, 'a')).toEqual([0]);
    expect(next[0].updatedAt).toBe(NOW);
    expect(takeOne(next, [item('set', 5)], 'a', 'item:set', NOW)).toBeNull();
    // The pouch says one, the stock none.
    expect(takeOne(pouches, [item('set', 0)], 'a', 'item:set', NOW)).toBeNull();
    expect(takeOne(pouches, [item('set', 5)], 'a', 'item:other', NOW)).toBeNull();
  });

  it('counts from what is really there, not from an old claim', () => {
    const next = takeOne([pouch('a', [line('set', 3, 3)])], [item('set', 2)], 'a', 'item:set', NOW);
    expect(have(next, 'a')).toEqual([1]);
  });

  it('fills up to what is wanted', () => {
    const r = putBack([pouch('a', [line('set', 2, 0), line('strip', 1, 1), free('Sucre', 2, 1)])], [item('set', 9), item('strip', 9)], 'a', NOW);
    expect(have(r.pouches, 'a')).toEqual([2, 1, 2]);
    expect(r.moved.map((m) => [m.name, m.n])).toEqual([['set', 2], ['Sucre', 1]]);
    expect(r.short).toEqual([]);
  });

  it('puts what there is, and says what is missing', () => {
    // 3 in all, 2 of them in the other pouch: one left at home.
    const pouches = [pouch('a', [line('set', 3, 0)]), pouch('b', [line('set', 2, 2)])];
    const r = putBack(pouches, [item('set', 3)], 'a', NOW);
    expect(have(r.pouches, 'a')).toEqual([1]);
    expect(have(r.pouches, 'b')).toEqual([2]);
    expect(r.short).toMatchObject([{ name: 'set', n: 2 }]);
    const none = putBack(r.pouches, [item('set', 3)], 'a', NOW);
    expect(none.moved).toEqual([]);
    expect(none.pouches).toBe(r.pouches);
  });

  it('fills one line alone, and undoes it', () => {
    const pouches = [pouch('a', [line('set', 2, 0), line('strip', 1, 0)])];
    const r = putBack(pouches, [item('set', 9), item('strip', 9)], 'a', NOW, ['item:set']);
    expect(have(r.pouches, 'a')).toEqual([2, 0]);
    expect(have(shift(r.pouches, 'a', r.moved.map((m) => ({ key: m.key, n: -m.n })), NOW), 'a')).toEqual([0, 0]);
  });
});

describe('cleanPouches', () => {
  it('is null for what is not a list, so an empty device never replaces the account', () => {
    expect(cleanPouches(undefined)).toBeNull();
    expect(cleanPouches({})).toBeNull();
    expect(cleanPouches([])).toEqual([]);
  });

  it('keeps what is right and drops the rest', () => {
    const got = cleanPouches([
      { id: 'a', name: '  Sac  ', icon: 'bandage', remind: '07:30', createdAt: 5, updatedAt: 6, lines: [line('set', 2.7, -1), line('set', 9, 9), { itemId: 'x'.repeat(65), name: '' }, { name: 'Sucre', want: Infinity, have: NaN }, null, 'no'] },
      { id: 'a', name: 'Again', lines: [] },
      { id: '', name: 'None', lines: [] },
      { id: 'b', name: 'Off', remind: null, lines: 'x' },
      { id: 'c', name: 'Odd', remind: '25:00', lines: [] },
      null,
    ]);
    expect(got).toEqual([
      { id: 'a', name: 'Sac', icon: 'bandage', remind: '07:30', createdAt: 5, updatedAt: 6, lines: [{ itemId: 'set', name: 'set', want: 2, have: 0 }, { name: 'Sucre', want: 0, have: 0 }] },
      { id: 'b', name: 'Off', remind: null, lines: [], createdAt: 0, updatedAt: 0 },
      { id: 'c', name: 'Odd', lines: [], createdAt: 0, updatedAt: 0 },
    ]);
    // Cleaned again it is the same, or two devices would answer each other for ever.
    expect(hash(cleanPouches(got))).toBe(hash(got));
  });

  it('has a limit, well under what one record can hold', () => {
    const many = Array.from({ length: 20 }, (_, p) => pouch(`p${p}`, Array.from({ length: 80 }, (_, i) => line(`item-with-an-id-${i}`, 1, 1))));
    const got = cleanPouches(many)!;
    expect(got).toHaveLength(MAX_POUCHES);
    expect(got[0].lines).toHaveLength(MAX_LINES);
    expect(JSON.stringify(got).length).toBeLessThan(50_000);
  });
});

describe('settings/pouches', () => {
  const key = keyOf('settings', 'pouches');
  const row = { store: 'settings' as const, id: 'pouches', data: { list: [pouch('a', [])] }, deleted: false, updated_at: '2027-01-12T09:00:00Z' };
  it('a device without any takes the account’s, and sends nothing over them', () => {
    const got = planPull({}, {}, [row]);
    expect(got.changes).toHaveLength(1);
    // Before it is applied, or by an app that could not keep it: no deletion goes out.
    expect(planPush({}, got.known, '').rows).toEqual([]);
    expect(planPush({ [key]: row.data }, got.known, '').rows).toEqual([]);
  });
});

describe('the reminder', () => {
  const items = [item('set', 9)];
  const short = pouch('a', [line('set', 2, 1)]);
  const full = pouch('a', [line('set', 2, 2)]);
  const other: Reminder = { id: 'x', kind: 'custom', title: 'Eau', time: '09:00', enabled: true };

  it('is there while something is missing, once, and goes when the pouch is complete', () => {
    const made = planReminders([other], [short], items, NOW, title);
    expect(made).toHaveLength(2);
    expect(made[1]).toMatchObject({ id: 'pouch-a', kind: 'custom', title: 'Compléter : Trousse a', time: '19:00', everyDays: 1, nextDue: '2027-01-12', enabled: true, preset: 'pouch:a', link: '/pouch/a' });
    // It takes nothing from the stock when it is marked done.
    expect(made[1].itemId ?? made[1].uses).toBeUndefined();
    expect(planReminders(made, [full], items, NOW, title)).toEqual([other]);
  });

  it('leaves the one that is there as it is: the very same list', () => {
    const later = { ...planReminders([], [short], items, NOW, title)[0], time: '20:15', later: { day: '2027-01-12', until: '2027-01-12T21:00:00Z' } };
    const list = [other, later];
    expect(planReminders(list, [short], items, NOW + 86_400_000, title)).toBe(list);
    const none = [other];
    expect(planReminders(none, [full], items, NOW, title)).toBe(none);
  });

  it('keeps one of two made on two devices, and goes with its pouch or when turned off', () => {
    const [one] = planReminders([], [short], items, NOW, title);
    const two = [one, { ...one, id: 'elsewhere' }];
    expect(planReminders(two, [short], items, NOW, title)).toEqual([one]);
    expect(planReminders(two, [{ ...short, remind: null }], items, NOW, title)).toEqual([]);
    expect(planReminders(two, [], items, NOW, title, ['a'])).toEqual([]);
    // A pouch this device doesn't know yet: not its business.
    expect(planReminders([one], [], items, NOW, title)).toEqual([one]);
  });

  it('starts today, or tomorrow once the hour has passed', () => {
    expect(firstDay('19:00', Date.parse('2027-01-12T18:59:00+01:00'))).toBe('2027-01-12');
    expect(firstDay('19:00', Date.parse('2027-01-12T19:00:00+01:00'))).toBe('2027-01-13');
    expect(firstDay('19:00', Date.parse('2027-12-31T23:30:00+01:00'))).toBe('2028-01-01');
  });

  it('is not off by a day when the clocks change', () => {
    // 28 March 2027: a day of 23 hours in Paris. 31 October: one of 25.
    expect(firstDay('19:00', Date.parse('2027-03-27T23:59:00+01:00'))).toBe('2027-03-28');
    expect(firstDay('00:30', Date.parse('2027-03-28T00:45:00+01:00'))).toBe('2027-03-29');
    expect(firstDay('00:10', Date.parse('2027-10-31T00:15:00+02:00'))).toBe('2027-11-01');
    expect(firstDay('19:00', Date.parse('2027-10-30T23:59:00+02:00'))).toBe('2027-10-31');
  });

  it('follows a new name and a new hour, and nothing else', () => {
    const list = planReminders([], [short], items, NOW, title);
    expect(followPouch(list, short, { ...short, lines: [] }, NOW, title)).toBe(list);
    expect(followPouch(list, short, { ...short, name: 'Voiture', remind: '09:00' }, NOW, title)[0]).toMatchObject({ id: 'pouch-a', title: 'Compléter : Voiture', time: '09:00', nextDue: '2027-01-13' });
  });
});

it('says an expiry date when it is near or past', () => {
  const day = 86_400_000;
  expect(expirySoon({ expiresAt: NOW + 31 * day }, NOW)).toBeNull();
  expect(expirySoon({}, NOW)).toBeNull();
  expect(expirySoon({ expiresAt: NOW + 10 * day }, NOW)?.past).toBe(false);
  // On the day itself it is still good.
  expect(expirySoon({ expiresAt: Date.parse('2027-01-12T00:00:00+01:00') }, NOW)?.past).toBe(false);
  expect(expirySoon({ expiresAt: NOW - day }, NOW)?.past).toBe(true);
});

it('suggests only what is really in the stock', () => {
  const got = suggested([item('Cathéters', 9, { type: 'pumpSite' }), item('Fiasp', 0, { type: 'insulin' }), item('Doliprane', 9, { type: 'medication' }), item('Sucre', 2)]);
  expect(got.map((i) => i.name)).toEqual(['Cathéters', 'Sucre']);
});

it('belongs to the stock, with or without an account', () => {
  expect(sectionOf('/pouch/a', '/')).toBe('/stock');
  expect(guestMay('/pouch/new')).toBe(true);
});
