import { describe, expect, it } from 'vitest';
import { countryCode, hourlyToWrite, parseEvents, parseReadings, parseRedirect, parseStatus, parseTime, patientData, warmupSince, withoutManual } from './carelinkParse';
import type { Entry } from './diabetes';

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

const marker = (type: string, time: string, dataValues?: unknown) => ({ type, timestamp: time, displayTime: time, data: { dataValues } });
const bolus = (time: string, amount: unknown, activationType = 'RECOMMENDED', completed: unknown = true) =>
  marker('INSULIN', time, { activationType, bolusType: 'FAST', deliveredFastAmount: amount, programmedFastAmount: amount, completed, insulinType: 'X' });
const events = (markers: unknown[], now = NOW) => parseEvents({ patientData: { markers } }, TZ, now);
const minute = (iso: string) => Math.floor(Date.parse(iso) / 60_000);

describe('parseEvents', () => {
  it('turns meals, boluses, auto basal and fingersticks into pump entries, oldest first', () => {
    const list = events([
      bolus('2026-12-15T12:02:30', '4.5'),
      marker('MEAL', '2026-12-15T12:00:00', { amount: '45' }),
      bolus('2026-12-15T13:00:00', 0.3, 'AUTOCORRECTION', 'true'),
      marker('AUTO_BASAL_DELIVERY', '2026-12-15T13:05:00', { bolusAmount: '0.075' }),
      marker('BG_READING', '2026-12-15T14:00:00', { unitValue: '162', bgUnits: 'MGDL' }),
      marker('AUTO_MODE_STATUS', '2026-12-15T14:05:00', {}),
      marker('LOW_GLUCOSE_SUSPENDED', '2026-12-15T14:10:00'),
    ]);
    expect(list.map((e) => [e.kind, e.insulin, e.value, e.auto])).toEqual([
      ['carbs', undefined, 45, undefined],
      ['insulin', 'rapid', 4.5, undefined],
      ['insulin', 'rapid', 0.3, true],
      ['insulin', 'basal', 0.08, true],
      ['glucose', undefined, 162, undefined],
    ]);
    expect(list[1]).toEqual({
      id: `pump-insulin-${minute('2026-12-15T11:02:00Z')}`,
      at: '2026-12-15T11:02:30.000Z',
      kind: 'insulin',
      insulin: 'rapid',
      value: 4.5,
      source: 'pump',
    });
  });

  it('skips what was not delivered and whatever is missing or unreadable', () => {
    expect(
      events([
        bolus('2026-12-15T12:00:00', 4, 'MANUAL', false),
        bolus('2026-12-15T12:01:00', 4, 'MANUAL', 'false'),
        bolus('2026-12-15T12:02:00', '0'),
        marker('INSULIN', '2026-12-15T12:03:00', {}),
        marker('MEAL', '2026-12-15T12:04:00'),
        marker('MEAL', '2026-12-15T12:05:00', { amount: 'abc' }),
        marker('MEAL', 'yesterday', { amount: 10 }),
        { type: 'MEAL', data: { dataValues: { amount: 10 } } },
        { type: 'BG_READING' },
        marker('BG_READING', '2026-12-16T09:00:00', { unitValue: 100 }),
        null,
        'x',
      ]),
    ).toEqual([]);
    expect(parseEvents({}, TZ, NOW)).toEqual([]);
    expect(parseEvents(null, TZ, NOW)).toEqual([]);
  });

  it('converts mmol/L and accepts a comma', () => {
    expect(events([marker('BG_READING', '2026-12-15T12:00:00', { unitValue: '5,5', bgUnits: 'MMOL_L' })])[0].value).toBe(99);
  });

  it('numbers events of the same minute, without renumbering when one completes later', () => {
    const at = '2026-12-15T12:00:00';
    const base = `pump-insulin-${minute('2026-12-15T11:00:00Z')}`;
    expect(events([bolus(at, 1), bolus(at, 2), marker('MEAL', at, { amount: 20 })]).map((e) => e.id)).toEqual([
      base,
      `${base}-1`,
      `pump-meal-${minute('2026-12-15T11:00:00Z')}`,
    ]);
    expect(events([bolus(at, 1, 'MANUAL', false), bolus(at, 2)]).map((e) => e.id)).toEqual([`${base}-1`]);
  });

  it('keeps the right instant on both sides of a DST change', () => {
    const now = Date.parse('2026-10-25T12:00:00Z');
    const list = events([marker('MEAL', '2026-10-25T01:30:00', { amount: 10 }), marker('MEAL', '2026-10-25T03:30:00', { amount: 10 })], now);
    expect(list.map((e) => e.at)).toEqual(['2026-10-24T23:30:00.000Z', '2026-10-25T02:30:00.000Z']);
    const spring = Date.parse('2026-03-29T12:00:00Z');
    expect(events([marker('MEAL', '2026-03-29T03:30:00', { amount: 10 })], spring)[0].at).toBe('2026-03-29T01:30:00.000Z');
  });
});

describe('withoutManual', () => {
  const pump = events([
    bolus('2026-12-15T12:00:00', 4.5),
    bolus('2026-12-15T12:10:00', 4.5),
    bolus('2026-12-15T12:05:00', 4.5, 'AUTOCORRECTION'),
    marker('MEAL', '2026-12-15T12:00:00', { amount: 45 }),
  ]);
  const typed = (patch: Partial<Entry>): Entry => ({ id: 'm', at: '2026-12-15T11:04:00.000Z', kind: 'insulin', insulin: 'rapid', value: 5, ...patch });
  const ids = (manual: Entry[]) => withoutManual(pump, manual).map((e) => `${e.kind}@${e.at.slice(11, 16)}`);

  it('lets one manual entry stand for the oldest matching event only, never an automatic one', () => {
    expect(ids([typed({})])).toEqual(['carbs@11:00', 'insulin@11:00', 'insulin@11:10']);
    expect(ids([typed({ kind: 'carbs', insulin: undefined, value: 40 })])).toEqual(['insulin@11:00', 'insulin@11:00', 'insulin@11:10']);
  });

  it('keeps events too far in time or value, of the other insulin, or matched only by pump entries', () => {
    for (const patch of [{ at: '2026-12-15T11:30:00.000Z' }, { value: 6 }, { insulin: 'basal' as const }, { source: 'pump' as const }]) {
      expect(withoutManual(pump, [typed(patch)])).toHaveLength(pump.length);
    }
  });
});

const basalAt = (time: string, amount: unknown = '0.075') => marker('AUTO_BASAL_DELIVERY', time, { bolusAmount: amount });
/** Every 5 minutes of the wall-clock hour `hh`. */
const fullHour = (day: string, hh: string) => Array.from({ length: 12 }, (_, i) => basalAt(`${day}T${hh}:${String(i * 5).padStart(2, '0')}:00`));

describe('hourly sums of automatic insulin', () => {
  it('makes one basal and one bolus entry per hour, stamped at its start', () => {
    const list = events([
      ...fullHour('2026-12-15', '12'),
      bolus('2026-12-15T12:10:00', 0.1, 'AUTOCORRECTION'),
      bolus('2026-12-15T12:40:00', '0.25', 'AUTOCORRECTION'),
      basalAt('2026-12-15T13:00:00', 0.05),
      bolus('2026-12-15T12:30:00', 4),
    ]);
    const noon = Date.parse('2026-12-15T11:00:00Z');
    expect(list.map((e) => [e.id, e.at.slice(11, 16), e.value])).toEqual([
      [`pump-autobasal-${noon}`, '11:00', 0.9],
      [`pump-autobolus-${noon}`, '11:00', 0.35],
      [`pump-insulin-${minute('2026-12-15T11:30:00Z')}`, '11:30', 4],
      [`pump-autobasal-${noon + 3_600_000}`, '12:00', 0.05],
    ]);
    expect(list[0]).toMatchObject({ kind: 'insulin', insulin: 'basal', auto: true, source: 'pump' });
    expect(list[1]).toMatchObject({ kind: 'insulin', insulin: 'rapid', auto: true, source: 'pump' });
  });

  it('follows the local hour through both DST nights', () => {
    // 25 October: 02:xx happens twice and the pump cannot say which, so both share one bucket.
    const autumn = events([...fullHour('2026-10-25', '01'), ...fullHour('2026-10-25', '02'), ...fullHour('2026-10-25', '02'), ...fullHour('2026-10-25', '03')], Date.parse('2026-10-25T12:00:00Z'));
    expect(autumn.map((e) => [e.at.slice(11, 16), e.value])).toEqual([['23:00', 0.9], ['01:00', 1.8], ['02:00', 0.9]]);
    const spring = events([...fullHour('2026-03-29', '01'), ...fullHour('2026-03-29', '03')], Date.parse('2026-03-29T12:00:00Z'));
    expect(spring.map((e) => e.at.slice(11, 16))).toEqual(['00:00', '01:00']);
  });

  it('uses the local hour in a half-hour time zone', () => {
    const list = parseEvents({ markers: [basalAt('2026-12-15T12:45:00')] }, 'Asia/Kolkata', NOW);
    expect(list[0].at).toBe('2026-12-15T06:30:00.000Z');
  });
});

describe('hourlyToWrite', () => {
  // NOW is 22:00 in Paris on the 15th: 23 h before is 23:00 on the 14th.
  const list = events([...fullHour('2026-12-14', '22'), ...fullHour('2026-12-14', '23'), ...fullHour('2026-12-15', '21'), bolus('2026-12-15T21:00:00', 4)]);
  const [old, edge, last] = list.filter((e) => e.auto);
  const write = (stored: Parameters<typeof hourlyToWrite>[1]) => hourlyToWrite(list, stored, NOW).map((e) => e.id);

  it('rewrites only hours that began within the last 23 h, never a single event', () => {
    expect(old.at).toBe('2026-12-14T21:00:00.000Z');
    expect(write([])).toEqual([edge.id, last.id]);
    expect(write([{ id: last.id, deleted: false, data: { ...last, value: 0.3 } }])).toEqual([edge.id, last.id]);
  });

  it('leaves a deleted hour deleted and an unchanged one alone', () => {
    expect(write([{ id: last.id, deleted: true, data: null }])).toEqual([edge.id]);
    expect(write([{ id: edge.id, deleted: false, data: edge }])).toEqual([last.id]);
  });
});

describe('warmupSince', () => {
  // 22:00 in Paris; the slots carry the pump's wall clock.
  const slot = (time: string, sensorState: string, sg = 0) => ({ sg, sensorState, timestamp: `2026-12-15T${time}:00`, kind: 'SG' });
  const body = (...sgs: object[]) => ({ patientData: { sgs } });
  const since = (b: object) => warmupSince(b, parseReadings(b, TZ, NOW), TZ, NOW);

  it('is the first warm-up slot, even while the state says "updating"', () => {
    const b = body(slot('20:25', 'NO_DATA_FROM_PUMP'), slot('20:30', 'WARM_UP'), slot('20:35', 'WARM_UP'), slot('21:55', 'NO_DATA_FROM_PUMP'));
    expect(since(b)).toBe('2026-12-15T19:30:00.000Z');
    expect(parseStatus(b, [], NOW, TZ).warmupSince).toBe('2026-12-15T19:30:00.000Z');
  });
  it('ignores the readings of the previous sensor, and ends with the first new one', () => {
    const old = slot('18:00', 'NO_ERROR_MESSAGE', 120);
    expect(since(body(old, slot('20:30', 'WARM_UP')))).toBe('2026-12-15T19:30:00.000Z');
    expect(since(body(old, slot('20:30', 'WARM_UP'), slot('21:55', 'NO_ERROR_MESSAGE', 118)))).toBeUndefined();
  });
  it('forgets an old warm-up, and says nothing without one', () => {
    expect(since(body(slot('10:30', 'WARM_UP')))).toBeUndefined();
    expect(since(body(slot('21:30', 'NO_DATA_FROM_PUMP')))).toBeUndefined();
    expect(warmupSince({}, [], TZ, NOW)).toBeUndefined();
  });
});
