import { describe, expect, it } from 'vitest';
import type { Item } from './predict';
import { cleanModes, currentTrip, packing, shiftTime, sickPlan, sickTimes, tripDays, zoneOffset } from './modes';

const item = (id: string, extra: Partial<Item>): Item => ({ id, name: id, icon: 'cube', unit: 'pcs', qty: 0, minQty: 1, leadDays: 3, createdAt: 1, type: 'other', ...extra });

describe('trips', () => {
  it('counts both ends, and finds the trip under way or next', () => {
    expect(tripDays({ from: '2027-03-01', to: '2027-03-10' })).toBe(10);
    const trips = [
      { id: 'a', name: '', from: '2027-01-01', to: '2027-01-05', margin: 2 },
      { id: 'b', name: '', from: '2027-04-01', to: '2027-04-05', margin: 2 },
      { id: 'c', name: '', from: '2027-02-28', to: '2027-03-03', margin: 2 },
    ];
    expect(currentTrip(trips, '2027-03-02')?.id).toBe('c');
    expect(currentTrip(trips, '2027-03-04')?.id).toBe('b');
    expect(currentTrip(trips, '2027-05-01')).toBeUndefined();
  });

  it('packs daily use × days × margin, and says what is missing', () => {
    const rows = packing(
      [item('strips', { usagePerDay: 4, qty: 50 }), item('sensor', { type: 'sensor', changeEveryDays: 10, qty: 1 }), item('cream', { qty: 2 })],
      [],
      10,
      2,
      Date.now(),
    );
    expect(rows).toEqual([
      { itemId: 'strips', need: 80, have: 50, missing: 30 },
      { itemId: 'sensor', need: 2, have: 1, missing: 1 },
    ]);
  });

  it('keeps only what can be read back', () => {
    expect(cleanModes({ trips: [{ id: 'a', from: '2027-01-02', to: '2027-01-01' }, { id: 'b', from: '2027-01-01', to: '2027-01-03', tz: 'Mars/Olympus', margin: 7 }] })).toEqual({
      trips: [{ id: 'b', name: '', from: '2027-01-01', to: '2027-01-03', margin: 2 }],
    });
    expect(cleanModes({ sick: { since: '2027-01-01', every: 5 }, plan: '  ', trips: [] })).toEqual({ sick: { since: '2027-01-01', every: 3 }, trips: [] });
    expect(cleanModes({ plan: 'Appeler le service', trips: [] })).toEqual({ plan: 'Appeler le service', trips: [] });
    expect(cleanModes(null)).toBeNull();
  });
});

describe('time zones', () => {
  it('reads a home time in the destination, across the day line and summer time', () => {
    expect(zoneOffset('Europe/Paris', Date.parse('2027-01-15T12:00:00Z'))).toBe(60);
    expect(zoneOffset('Europe/Paris', Date.parse('2027-07-15T12:00:00Z'))).toBe(120);
    expect(shiftTime('08:00', '2027-01-15', 'Europe/Paris', 'America/New_York')).toEqual({ time: '02:00', dayShift: 0 });
    expect(shiftTime('22:00', '2027-01-15', 'Europe/Paris', 'Asia/Tokyo')).toEqual({ time: '06:00', dayShift: 1 });
    expect(shiftTime('01:30', '2027-01-15', 'Europe/Paris', 'America/Los_Angeles')).toEqual({ time: '16:30', dayShift: -1 });
    expect(shiftTime('09:00', '2027-01-15', 'Europe/Paris', 'Asia/Kolkata')).toEqual({ time: '13:30', dayShift: 0 });
  });
});

describe('sick days', () => {
  it('never rings for a time already past: it waits for tomorrow', () => {
    const at = (h: number, m: number) => new Date(2027, 0, 31, h, m).getTime();
    expect(sickPlan(4, at(23, 46)).every((p) => p.day === '2027-02-01')).toBe(true);
    expect(sickPlan(4, at(12, 0))).toEqual([
      { time: '08:00', day: '2027-02-01' },
      { time: '12:00', day: '2027-02-01' },
      { time: '16:00', day: '2027-01-31' },
      { time: '20:00', day: '2027-01-31' },
    ]);
  });
  it('checks every few hours while awake', () => {
    expect(sickTimes(4)).toEqual(['08:00', '12:00', '16:00', '20:00']);
    expect(sickTimes(3)).toEqual(['08:00', '11:00', '14:00', '17:00', '20:00']);
  });
});
