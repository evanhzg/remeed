import { describe, expect, it } from 'vitest';
import { countSources, minutesSince } from './sources';

describe('sources', () => {
  it('tells what was typed from what came from the sensor or the pump', () => {
    const c = countSources(
      [
        { id: 'cl-1', at: '2027-01-01T08:00:00Z', kind: 'glucose', value: 120 },
        { id: 'a', at: '2027-01-01T09:00:00Z', kind: 'glucose', value: 140 },
        { id: 'b', at: '2027-01-01T10:00:00Z', kind: 'insulin', value: 4, source: 'pump' },
        { id: 'c', at: '2027-01-01T11:00:00Z', kind: 'insulin', value: 2 },
        { id: 'd', at: '2027-01-01T12:00:00Z', kind: 'carbs', value: 60 },
      ],
      [{ id: 'k', kind: 'check', at: '2027-01-02T08:00:00Z', values: { mood: 3 } }],
    );
    expect(c).toMatchObject({ glucoseTyped: 1, glucoseSensor: 1, insulinTyped: 1, insulinPump: 1, carbs: 1, checks: 1 });
    expect(c.lastTyped).toBe(Date.parse('2027-01-01T12:00:00Z'));
    expect(c.lastCheck).toBe(Date.parse('2027-01-02T08:00:00Z'));
  });
  it('minutes since, never negative', () => {
    const now = Date.parse('2027-01-01T10:00:00Z');
    expect(minutesSince('2027-01-01T09:15:30Z', now)).toBe(44);
    expect(minutesSince('2027-01-01T10:05:00Z', now)).toBe(0);
    expect(minutesSince(undefined, now)).toBeNull();
  });
});
