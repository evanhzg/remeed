import { describe, expect, it } from 'vitest';
import { countryCode, parseReadings, parseRedirect, parseStatus, parseTime, patientData } from './carelinkParse';

const NOW = Date.parse('2026-12-15T21:00:00Z'); // 22:00 in Paris
const TZ = 'Europe/Paris';

describe('parseTime', () => {
  it('reads the pump wall clock in the owner time zone, ignoring a wrong offset', () => {
    expect(new Date(parseTime('2026-12-15T21:55:00.000Z', TZ, NOW)!).toISOString()).toBe('2026-12-15T20:55:00.000Z');
    expect(new Date(parseTime('2026-12-15T21:55:00', TZ, NOW)!).toISOString()).toBe('2026-12-15T20:55:00.000Z');
    expect(new Date(parseTime('2026-07-15T21:55:00+00:00', TZ, Date.parse('2026-07-15T21:00:00Z'))!).toISOString()).toBe('2026-07-15T19:55:00.000Z');
  });

  it('trusts the offset when the wall-clock reading would be in the future', () => {
    // 21:58Z read as Paris wall clock is 20:58Z: fine. But 23:30 Paris would be after "now".
    expect(new Date(parseTime('2026-12-15T22:30:00+01:00', TZ, Date.parse('2026-12-15T21:31:00Z'))!).toISOString()).toBe('2026-12-15T21:30:00.000Z');
  });

  it('rejects garbage', () => {
    expect(parseTime('yesterday', TZ, NOW)).toBeNull();
  });
});

describe('parseReadings', () => {
  const body = {
    data: {
      patientData: {
        sgs: [
          { sg: 142, datetime: '2026-12-15T21:50:00.000Z', sensorState: 'NO_ERROR_MESSAGE' },
          { sg: 0, datetime: '2026-12-15T21:45:00.000Z', sensorState: 'SG_BELOW_40_MGDL' },
          { sg: 138, datetime: '2026-12-15T21:45:00.000Z', sensorState: 'CALIBRATING' },
          { sg: 150, timestamp: '2026-12-15T21:55:00.000Z', sensorState: 'NO_ERROR_MESSAGE' },
          { sg: 155, datetime: '2026-12-15T21:55:01.000Z' },
        ],
        lastSGTrend: 'UP',
        activeInsulin: { amount: 1.6 },
        reservoirRemainingUnits: 124,
        pumpBatteryLevelPercent: 75,
        sensorDurationHours: 61,
        medicalDeviceInformation: { modelNumber: 'MMT-1886' },
        cgmInfo: { sensorProductModel: 'SIMPLERA_SYNC' },
        therapyAlgorithmState: { autoModeShieldState: 'AUTO_BASAL' },
        pumpSuspended: false,
      },
    },
  };

  it('keeps valid readings, oldest first, one per 5-minute slot', () => {
    const r = parseReadings(body, TZ, NOW);
    expect(r.map((x) => [x.at, x.value])).toEqual([
      ['2026-12-15T20:50:00.000Z', 142],
      ['2026-12-15T20:55:01.000Z', 155],
    ]);
    // Same slot, same id, poll after poll.
    expect(parseReadings(body, TZ, NOW)[0].id).toBe(r[0].id);
  });

  it('reads pump and sensor status', () => {
    const s = parseStatus(body, parseReadings(body, TZ, NOW), NOW);
    expect(s).toMatchObject({
      status: 'connected',
      lastValue: 155,
      trend: 'UP',
      activeInsulin: 1.6,
      reservoirUnits: 124,
      pumpBatteryPercent: 75,
      sensorHoursLeft: 61,
      pumpModel: 'MMT-1886',
      sensorModel: 'SIMPLERA_SYNC',
      autoMode: 'AUTO_BASAL',
      pumpSuspended: false,
    });
  });

  it('reads carepartner v13 answers (patientData at the top) and empty slots', () => {
    const v13 = { metadata: {}, patientData: { sgs: [{ sg: 0, kind: 'SG', version: 1 }, { sg: 120, datetime: '2026-12-15T21:50:00.000Z', kind: 'SG' }], conduitInRange: false, pumpCommunicationState: false } };
    expect(parseReadings(v13, TZ, NOW).map((r) => r.value)).toEqual([120]);
    expect(parseStatus(v13, [], NOW).pumpInRange).toBe(false);
  });

  it('accepts an unwrapped body and an empty one', () => {
    expect(patientData({ sgs: [] })).toEqual({ sgs: [] });
    expect(parseReadings({}, TZ, NOW)).toEqual([]);
    expect(parseStatus({}, [], NOW).lastReading).toBeUndefined();
  });
});

describe('parseRedirect', () => {
  it('extracts the code and state from what the owner pastes', () => {
    expect(parseRedirect('com.medtronic.carepartner:/sso?code=abc-123_X&state=s1')).toEqual({ code: 'abc-123_X', state: 's1' });
    expect(parseRedirect('location: com.medtronic.carepartner:/sso?state=s2&code=zz%2Fy ')).toEqual({ code: 'zz/y', state: 's2' });
    expect(parseRedirect('nothing here')).toBeNull();
  });
});

describe('countryCode', () => {
  it('prefers the time zone, then the language region, then FR', () => {
    expect(countryCode('Europe/Paris', ['en-US'])).toBe('FR');
    expect(countryCode('Europe/Brussels', [])).toBe('BE');
    expect(countryCode('Asia/Tokyo', ['de-CH', 'fr'])).toBe('CH');
    expect(countryCode(undefined, ['fr'])).toBe('FR');
  });
});
