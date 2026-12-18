import { describe, expect, it } from 'vitest';
import { closedRhythm, countDays, onTimeRhythm, windowDays } from './rhythm';

const local = (s: string) => new Date(s).getTime();

describe('the window', () => {
  it('is the last n days, today last', () => {
    expect(windowDays(3, local('2026-12-14T08:00'))).toEqual(['2026-12-12', '2026-12-13', '2026-12-14']);
    expect(windowDays(2, local('2026-12-14T08:00'), 7)).toEqual(['2026-12-06', '2026-12-07']);
  });

  it('loses no day over a clock change, early or late in the day', () => {
    // Paris: summer time ends on 2026-10-25, begins on 2026-03-29.
    expect(windowDays(3, local('2026-10-26T00:30'))).toEqual(['2026-10-24', '2026-10-25', '2026-10-26']);
    expect(windowDays(3, local('2026-03-30T23:30'))).toEqual(['2026-03-28', '2026-03-29', '2026-03-30']);
    expect(new Set(windowDays(14, local('2026-10-31T23:59'))).size).toBe(14);
  });
});

describe('counts', () => {
  const days = ['2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13', '2026-12-14'];

  it('says "n days out of m", whatever the order of the days', () => {
    expect(closedRhythm({ closed: ['2026-12-14', '2026-12-08', '2026-12-10', '2026-11-01'] }, days)).toEqual({ days: 3, of: 7 });
    expect(closedRhythm(null, days)).toEqual({ days: 0, of: 7 });
  });

  it('counts only the days a test applies to', () => {
    expect(countDays(days, (d) => (d < '2026-12-10' ? null : d.endsWith('4')))).toEqual({ days: 1, of: 5 });
  });

  it('counts the days with every dose on time, among days with doses', () => {
    const doses = {
      '2026-12-12': { planned: 2, taken: 2, onTime: 2 },
      '2026-12-13': { planned: 2, taken: 2, onTime: 1 },
      '2026-12-14': { planned: 1, taken: 0, onTime: 0 },
      '2026-12-11': { planned: 0, taken: 0, onTime: 0 },
    };
    expect(onTimeRhythm({ closed: [], doses }, days)).toEqual({ days: 1, of: 3 });
    expect(onTimeRhythm(null, days)).toEqual({ days: 0, of: 0 });
  });
});
