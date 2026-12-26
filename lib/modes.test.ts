import { describe, expect, it } from 'vitest';
import type { Item } from './predict';
import { cleanModes, currentTrip, dayNumber, MAX_CHECKS, MAX_RECORD, nextCheck, packing, recordSize, shiftTime, sickPlan, sickTimes, tripDays, zoneOffset } from './modes';
import { sickSummary } from './modesText';

process.env.TZ = 'Europe/Paris';

const item = (id: string, extra: Partial<Item>): Item => ({ id, name: id, icon: 'cube', unit: 'pcs', qty: 0, minQty: 1, leadDays: 3, createdAt: Date.now(), type: 'other', ...extra });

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

describe('sick day checks', () => {
  const at = Date.parse('2027-03-27T21:30:00Z');
  const check = { id: 'c1', at, glucose: 180, ketones: 0.6, temp: 38.4, drank: true, vomit: true, feel: 2, note: 'Frissons' };

  it('keeps an old record as it was', () => {
    const old = { sick: { since: '2027-01-01', every: 4 }, plan: 'Appeler', trips: [] };
    expect(cleanModes(old)).toEqual(old);
  });

  it('keeps checks and past sick days, and drops only what is broken', () => {
    const past = { from: '2027-01-01', to: '2027-01-03', every: 3, checks: [check] };
    const full = { sick: { since: '2027-03-27', every: 3, checks: [check] }, trips: [], past: [past] };
    expect(cleanModes(full)).toEqual(full);
    expect(
      cleanModes({
        sick: { since: '2027-03-27', every: 3, checks: [{ ...check, glucose: 5000, temp: 3, feel: 9, drank: 'yes', ketones: -1 }, { at }, null] },
        trips: [],
        past: [{ ...past, to: '2026-01-01' }, null, past],
      }),
    ).toEqual({ sick: { since: '2027-03-27', every: 3, checks: [{ id: 'c1', at, vomit: true, note: 'Frissons' }] }, trips: [], past: [past] });
  });

  it('keeps the last 10 sick days, 200 checks each at most, and stays small enough to sync', () => {
    const checks = Array.from({ length: 250 }, (_, i) => ({ id: `c${i}`, at: at + i }));
    expect(cleanModes({ sick: { since: '2027-03-27', every: 3, checks }, trips: [] })?.sick?.checks).toHaveLength(MAX_CHECKS);
    const past = Array.from({ length: 14 }, (_, i) => ({ from: `2027-01-${String(i + 1).padStart(2, '0')}`, to: '2027-02-01', every: 3, checks: [] }));
    expect(cleanModes({ past, trips: [] })?.past?.map((p) => p.from)).toEqual(past.slice(4).map((p) => p.from));
    const heavy = checks.map((c) => ({ ...c, note: 'é'.repeat(300) }));
    const trips = [{ id: 't', name: '', from: '2027-01-01', to: '2027-01-02', margin: 2 }];
    const out = cleanModes({ sick: { since: '2027-03-27', every: 3, checks: heavy }, plan: 'Appeler', trips, past: [{ ...past[0], checks: heavy }] })!;
    expect(recordSize(out)).toBeLessThanOrEqual(MAX_RECORD);
    expect(out.plan).toBe('Appeler');
    expect(out.trips).toEqual(trips);
    expect(out.sick!.checks!.at(-1)!.id).toBe('c249');
  });

  it('counts calendar days, across the change to summer time in Paris', () => {
    expect(dayNumber('2027-03-27', '2027-03-27')).toBe(1);
    expect(dayNumber('2027-03-27', '2027-03-29')).toBe(3);
    expect(dayNumber('2027-10-30', '2027-11-01')).toBe(3);
    expect(dayNumber('2027-03-29', '2027-03-27')).toBe(1);
  });

  it('gives the next check, today or tomorrow', () => {
    const paris = (s: string) => Date.parse(s);
    expect(nextCheck(3, paris('2027-03-28T16:10:00+02:00'))).toEqual({ time: '17:00', tomorrow: false });
    expect(nextCheck(3, paris('2027-03-27T21:00:00+01:00'))).toEqual({ time: '08:00', tomorrow: true });
    expect(nextCheck(4, paris('2027-10-31T07:59:00+01:00'))).toEqual({ time: '08:00', tomorrow: false });
  });

  it('writes the checks by day and hour for the doctor', () => {
    const later = { id: 'c2', at: Date.parse('2027-03-28T06:05:00Z'), glucose: 100.8896 };
    const text = sickSummary({ from: '2027-03-27', to: '2027-03-28', every: 3, checks: [check, later] }, 'mmol/L');
    // 22:30 the evening before the change of time, 08:05 after it.
    // The hours are written as the device's region does: 22:30 or 10:30 PM.
    const [late, early] = [/(22:30|10:30\sPM)/.exec(text)![0], /(08:05|8:05\sAM)/.exec(text)![0]];
    expect(text).toMatch(/(22:30|10:30\sPM) · .*10[,.]0 mmol\/L.*0[,.]6 mmol\/L.*38[,.]4 °C.*Frissons/);
    expect(text).toMatch(/(08:05|8:05\sAM) · .*5[,.]6 mmol\/L/);
    expect(text.indexOf(late)).toBeLessThan(text.indexOf(early));
    expect(sickSummary({ from: '2027-01-01', to: '2027-01-01', every: 3, checks: [] }, 'mg/dL').split('\n').length).toBe(4);
  });
});
