import { describe, expect, it } from 'vitest';
import type { Entry } from './diabetes';
import {
  type Details,
  inferType,
  insulinBasis,
  insulinDailyUnits,
  insulinUsage,
  intakeReminders,
  joinDateTime,
  migrateItems,
  nextIntakes,
  nextSite,
  medicationUsage,
  parseDay,
  normTime,
  openExpiry,
  posologyUsage,
  PUMP_SITES,
  pushSite,
  resolveItem,
  rxState,
  SENSOR_SITES,
  splitDateTime,
  stockUnitFor,
  typeOf,
} from './itemTypes';
import { DAY_MS, type Item, status } from './predict';

const NOW = new Date(2026, 11, 12, 12, 0).getTime();
const base = (o: Partial<Item> = {}): Item => ({
  id: 'x', name: 'x', icon: 'cube', unit: 'u', qty: 10, minQty: 0, leadDays: 3, createdAt: NOW, ...o,
});
const dose = (daysAgo: number, value: number, insulin: 'rapid' | 'basal' = 'rapid'): Entry => ({
  id: String(daysAgo) + insulin, at: new Date(NOW - daysAgo * DAY_MS).toISOString(), kind: 'insulin', value, insulin,
});

describe('type inference (migration)', () => {
  it.each([
    ['CGM sensor', 'pulse', 'sensor'],
    ['Capteur CGM', 'cube', 'sensor'],
    ['Pump site', 'git-commit', 'pumpSite'],
    ['Cathéter pompe', 'cube', 'pumpSite'],
    ['Insulin pen', 'eyedrop', 'insulin'],
    ["Stylo d'insuline", 'cube', 'insulin'],
    ['Pen needles', 'remove', 'supply'],
    ['Aiguilles stylo', 'cube', 'supply'],
    ['Test strips', 'barcode', 'supply'],
    ['Pills', 'medical', 'medication'],
    ['Comprimés', 'cube', 'medication'],
    ['Chocolat', 'cube', 'other'],
    ['Mon truc', 'pulse', 'sensor'], // icon fallback
  ])('%s / %s → %s', (name, icon, type) => expect(inferType({ name, icon })).toBe(type));

  it('keeps an explicit type', () => expect(typeOf({ type: 'supply', name: 'Pills', icon: 'medical' })).toBe('supply'));

  it('migrates old items without touching ids or fields', () => {
    const old = [base({ id: 'a', name: 'Pills', icon: 'medical' }), base({ id: 'b', type: 'other', name: 'Pills' })];
    const out = migrateItems(old);
    expect(out.map((i) => [i.id, i.type])).toEqual([['a', 'medication'], ['b', 'other']]);
    expect(out[0]).toMatchObject({ qty: 10, unit: 'u', leadDays: 3 });
    expect(migrateItems(undefined)).toEqual([]);
  });
});

describe('date + time', () => {
  it('round-trips', () => {
    const { day, time } = splitDateTime(NOW);
    expect(day).toBe('2026-12-12');
    expect(time).toBe('12:00');
    expect(joinDateTime(day, time)).toBe(NOW);
  });
  it('rejects bad input', () => {
    expect(joinDateTime('', '08:00')).toBeUndefined();
    expect(joinDateTime('2026-12-12', '25:00')).toBeUndefined();
    expect(normTime('8:05')).toBe('08:05');
    expect(normTime('8h30')).toBe('08:30');
    expect(normTime('nope')).toBeNull();
  });
});

describe('next rotation site', () => {
  it('starts at the first site with no history', () => expect(nextSite([], SENSOR_SITES)).toBe('armL'));
  it('moves on from the last site', () => expect(nextSite(['armL'], SENSOR_SITES)).toBe('armR'));
  it('goes round the whole list before reusing a site', () => {
    let h: string[] = [];
    const seen: string[] = [];
    for (let i = 0; i < PUMP_SITES.length; i++) {
      const s = nextSite(h, PUMP_SITES)!;
      seen.push(s);
      h = pushSite(h, s);
    }
    expect(new Set(seen).size).toBe(PUMP_SITES.length);
    expect(nextSite(h, PUMP_SITES)).toBe(PUMP_SITES[0]);
  });
  it('prefers an unused site over the least recent one', () => {
    expect(nextSite(['armL', 'armR', 'bellyL', 'bellyR', 'thighL'], SENSOR_SITES)).toBe('thighR');
  });
  it('copes with a custom last site and an empty list', () => {
    expect(nextSite(['elsewhere'], SENSOR_SITES)).toBe('armL');
    expect(nextSite([], [])).toBeUndefined();
  });
  it('caps the history', () => expect(pushSite(Array(12).fill('armL'), 'armR')).toHaveLength(12));
});

describe('posologie → usage', () => {
  const d: Details = { dose: 1, doseUnit: 'comprimé', times: ['08:00', '20:00'] };
  it('2 × 1 comprimé a day', () => expect(posologyUsage(d, 'comprimés', NOW)).toBe(2));
  it('accepts unit aliases', () => {
    expect(posologyUsage({ ...d, doseUnit: 'cp' }, 'Comprimés', NOW)).toBe(2);
    expect(posologyUsage({ ...d, doseUnit: 'tablet' }, 'pills', NOW)).toBe(2);
  });
  it('divides by every N days', () => expect(posologyUsage({ ...d, dose: 2, times: ['08:00'], everyDays: 2 }, 'comprimés', NOW)).toBe(1));
  it('is undefined when the units differ (mg of a box)', () => expect(posologyUsage({ ...d, doseUnit: 'mg' }, 'comprimés', NOW)).toBeUndefined());
  it('is undefined without times or after the end date', () => {
    expect(posologyUsage({ ...d, times: [] }, 'comprimés', NOW)).toBeUndefined();
    expect(posologyUsage({ ...d, endDate: '2026-12-01' }, 'comprimés', NOW)).toBeUndefined();
    expect(posologyUsage({ ...d, endDate: '2026-12-12' }, 'comprimés', NOW)).toBe(2);
  });
  it('feeds run-out prediction', () => {
    const it = resolveItem(base({ type: 'medication', unit: 'comprimés', qty: 20, details: d }), [], [], NOW);
    expect(status(it, NOW).daysLeft).toBe(10);
  });
});

describe('next intakes', () => {
  const d: Details = { times: ['20:00', '08:00'] };
  it('lists upcoming times in order', () => {
    const out = nextIntakes(d, NOW, NOW - DAY_MS, 3).map((t) => splitDateTime(t));
    expect(out).toEqual([
      { day: '2026-12-12', time: '20:00' },
      { day: '2026-12-13', time: '08:00' },
      { day: '2026-12-13', time: '20:00' },
    ]);
  });
  it('skips days for every N days, from the day it was added', () => {
    const anchor = new Date(2026, 11, 11).getTime();
    const out = nextIntakes({ times: ['08:00'], everyDays: 2 }, NOW, anchor, 2).map((t) => splitDateTime(t).day);
    expect(out).toEqual(['2026-12-13', '2026-12-15']);
  });
  it('stops at the end date', () => {
    expect(nextIntakes({ ...d, endDate: '2026-12-12' }, NOW, NOW, 3)).toHaveLength(1);
  });
});

describe('fin d’ordonnance', () => {
  it('warns inside the lead window', () => {
    expect(rxState({ rxEnd: '2026-12-24' }, NOW)).toEqual({ daysLeft: 13, level: 'soon' });
    expect(rxState({ rxEnd: '2027-02-01' }, NOW)?.level).toBe('ok');
    expect(rxState({ rxEnd: '2027-01-10', rxLeadDays: 30 }, NOW)?.level).toBe('soon');
  });
  it('is now once over, and null when unset', () => {
    expect(rxState({ rxEnd: '2026-12-01' }, NOW)?.level).toBe('now');
    expect(rxState({}, NOW)).toBeNull();
  });
});

describe('intake reminders', () => {
  const d: Details = { dose: 1.5, doseUnit: 'comprimé', times: ['20:00', '08:00'], everyDays: 1 };
  it('makes one routine reminder per time', () => {
    const out = intakeReminders({ id: 'm1', name: 'Metformine' }, d, [], NOW, NOW);
    expect(out.map((r) => r.time)).toEqual(['08:00', '20:00']);
    expect(out[0]).toMatchObject({ kind: 'custom', title: 'Metformine · 1.5 comprimé', everyDays: 1, enabled: true, preset: 'med:m1:08:00' });
    expect(out[0].nextDue).toBe('2026-12-13'); // 08:00 has passed today
    expect(out[1].nextDue).toBe('2026-12-12');
  });
  it('does not duplicate existing ones', () => {
    const out = intakeReminders({ id: 'm1', name: 'M' }, d, [{ preset: 'med:m1:08:00' }], NOW, NOW);
    expect(out.map((r) => r.time)).toEqual(['20:00']);
  });
});

describe('insulin usage from the log', () => {
  it('averages the last 14 days of the matching kind', () => {
    const entries = Array.from({ length: 14 }, (_, i) => dose(i, 20)).concat([dose(1, 10, 'basal'), dose(20, 500)]);
    expect(insulinDailyUnits(entries, 'rapid', NOW)).toBeCloseTo(20, 5);
    expect(insulinDailyUnits(entries, 'basal', NOW)).toBe(10); // one day noted, so that day's dose
  });
  it('averages over the days with a dose, not over unlogged ones (R029)', () => {
    // 12 days of glucose only, insulin noted on 3 of them.
    const glucose = Array.from({ length: 12 }, (_, i) => ({ ...dose(i + 1, 6), kind: 'glucose' as const }));
    const entries = [...glucose, dose(2, 30), dose(5, 30), dose(9, 30)];
    expect(insulinBasis(entries, 'rapid', NOW)).toEqual({ daily: 30, days: 3 });
    // Today, still under way, does not pull the figure down.
    expect(insulinBasis([...entries, dose(0, 4)], 'rapid', NOW)).toEqual({ daily: 30, days: 3 });
  });
  it('uses the log length when it is shorter than 14 days', () => {
    const entries = [dose(0.1, 10), dose(1, 10), dose(2, 10)];
    expect(insulinDailyUnits(entries, 'rapid', NOW)).toBeCloseTo(10, 5);
  });
  it('is null with no dose of that kind', () => {
    expect(insulinDailyUnits([dose(1, 10, 'basal')], 'rapid', NOW)).toBeNull();
    expect(insulinDailyUnits([], 'rapid', NOW)).toBeNull();
  });
  it('divides by units per container for run-out', () => {
    const entries = Array.from({ length: 14 }, (_, i) => dose(i, 30)); // 30 U/day
    const d: Details = { kind: 'rapid', unitsPerContainer: 300 };
    expect(insulinUsage(d, entries, NOW)).toBeCloseTo(0.1, 5);
    const it = resolveItem(base({ type: 'insulin', unit: 'pens', qty: 3, details: d }), entries, [], NOW);
    expect(status(it, NOW).daysLeft).toBeCloseTo(30, 3);
  });
  it('someone else\'s insulin is not counted from the main person\'s log', () => {
    const entries = Array.from({ length: 14 }, (_, i) => dose(i, 30));
    const d: Details = { kind: 'rapid', unitsPerContainer: 300 };
    const mamie = resolveItem(base({ type: 'insulin', unit: 'pens', qty: 3, usagePerDay: 0.05, details: d, for: { id: 'pm', name: 'Mamie', color: '#4f7cdb' } }), entries, [], NOW);
    expect(mamie.usagePerDay).toBe(0.05);
    expect(status(mamie, NOW).daysLeft).toBeCloseTo(60, 3);
  });
  it('falls back to the typed usage with no log', () => {
    const it = resolveItem(base({ type: 'insulin', usagePerDay: 0.2, details: { unitsPerContainer: 300 } }), [], [], NOW);
    expect(it.usagePerDay).toBe(0.2);
    expect(insulinUsage({}, [dose(0, 10)], NOW)).toBeNull();
  });
});

describe('open container', () => {
  it('expires 28 days after opening by default', () => {
    expect(openExpiry({ openedAt: NOW })).toBe(NOW + 28 * DAY_MS);
    expect(openExpiry({ openedAt: NOW, openDays: 56 })).toBe(NOW + 56 * DAY_MS);
    expect(openExpiry({})).toBeNull();
  });
  it('turns the item to "soon" then "now" through the predictor', () => {
    const mk = (days: number) => resolveItem(base({ type: 'insulin', qty: 5, usagePerDay: 0.01, leadDays: 3, details: { openedAt: NOW - days * DAY_MS } }), [], [], NOW);
    expect(status(mk(10), NOW).level).toBe('ok');
    expect(status(mk(26), NOW)).toMatchObject({ level: 'soon', reason: 'expiry' });
    expect(status(mk(29), NOW)).toMatchObject({ level: 'now', reason: 'expiry' });
  });
  it('keeps the earlier of two expiries', () => {
    const it = resolveItem(base({ type: 'insulin', expiresAt: NOW + 5 * DAY_MS, details: { openedAt: NOW } }), [], [], NOW);
    expect(it.expiresAt).toBe(NOW + 5 * DAY_MS);
  });
});

describe('a typed time is read, never guessed (R003)', () => {
  it.each([
    ['8pm', '20:00'],
    ['8:30 PM', '20:30'],
    ['8:30 p.m.', '20:30'],
    ['08:30P', '20:30'],
    ['08:pm', '20:00'],
    ['12am', '00:00'],
    ['12:15 pm', '12:15'],
    ['8h', '08:00'],
    ['20:30', '20:30'],
  ])('%s → %s', (typed, read) => expect(normTime(typed)).toBe(read));
  it.each(['25:99', '24:00', '12:60', '13pm', '0am', '8', '08:', '830', 'pm', '8:30 xx'])('refuses %s', (typed) => expect(normTime(typed)).toBeNull());
});

describe('a dose in mg keeps a stock of pieces (R005)', () => {
  it('stays in tablets or capsules', () => {
    expect(stockUnitFor('mg', 'comprimés', 'comprimés')).toBe('comprimés');
    expect(stockUnitFor('mg', 'gélules', 'comprimés')).toBe('gélules');
    expect(stockUnitFor('g', 'ml', 'comprimés')).toBe('comprimés');
  });
  it('follows the other dose units', () => {
    expect(stockUnitFor('gélule', 'comprimés', 'comprimés')).toBe('gélules');
    expect(stockUnitFor('ml', 'comprimés', 'comprimés')).toBe('ml');
  });

  const before = { details: { dose: 500, doseUnit: 'mg', times: ['08:00', '20:00'] }, unit: 'mg', usagePerDay: 1000 };
  const after = { details: before.details, unit: 'comprimés' };
  it('drops a use the posologie can no longer give (B4-04)', () => expect(medicationUsage(before, after, 1000, false)).toBeUndefined());
  it('keeps one typed since', () => expect(medicationUsage(before, after, 2, true)).toBe(2));
  it('keeps one that was typed by hand before', () => expect(medicationUsage({ ...before, usagePerDay: 3 }, after, 3, false)).toBe(3));
  it('counts pills once the strength is known', () => expect(medicationUsage(before, { details: { ...before.details, strength: 500 }, unit: 'comprimés' }, 1000, false)).toBe(2));
});

describe('a date that does not exist is not another one', () => {
  it.each(['2026-02-31', '2027-02-29', '2026-13-01', '31/12/2027'])('refuses %s', (day) => expect(parseDay(day)).toBeNull());
  it('reads a leap day', () => expect(parseDay('2028-02-29')).not.toBeNull());
});

describe('a time with a point', () => {
  it('is read', () => expect([normTime('9.30'), normTime('8.30 pm')]).toEqual(['09:30', '20:30']));
  it('needs its minutes', () => expect(normTime('9.')).toBeNull());
});
