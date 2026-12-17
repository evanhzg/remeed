import { describe, expect, it } from 'vitest';
import { dexcomError, dexcomId, libreHost, parseDexcom, parseLibreGraph, parseLibreLogin, parseLibrePeople, sensorStatus } from './sensorParse';

const NOW = Date.parse('2026-12-17T13:06:00.000Z');

describe('Dexcom Share', () => {
  const at = (iso: string) => `Date(${Date.parse(iso)})`;
  it('turns readings into 5-minute slots, oldest first, on the instant and not the phone clock', () => {
    const list = parseDexcom(
      [
        { WT: at('2026-12-17T13:04:00Z'), DT: 'Date(1-0500)', Value: 142, Trend: 'Flat' },
        { WT: at('2026-12-17T12:59:00Z'), Value: 138, Trend: 'FortyFiveUp' },
      ],
      NOW,
    );
    expect(list.map((r) => [r.at, r.value])).toEqual([['2026-12-17T12:59:00.000Z', 138], ['2026-12-17T13:04:00.000Z', 142]]);
    expect(new Set(list.map((r) => r.id)).size).toBe(2);
    expect(list[0].id).toMatch(/^cl-\d+$/);
  });
  it('reads a date with its offset, and drops what makes no sense', () => {
    expect(parseDexcom([{ DT: `Date(${NOW - 60_000}+0100)`, Value: 100 }], NOW)).toHaveLength(1);
    expect(parseDexcom([{ WT: at('2026-12-18T13:00:00Z'), Value: 100 }, { WT: at('2026-12-17T13:00:00Z'), Value: 0 }, { Value: 100 }, null, 'x'], NOW)).toEqual([]);
    expect(parseDexcom({ Code: 'x' }, NOW)).toEqual([]);
  });
  it('knows a refused login, a lock and an expired session', () => {
    expect(dexcomError({ Code: 'AccountPasswordInvalid', Message: 'Publisher account password failed' })).toBe('credentials');
    expect(dexcomError({ Code: 'SSO_InternalError', Message: 'Cannot Authenticate by AccountName' })).toBe('credentials');
    expect(dexcomError({ Code: 'SSO_AuthenticateMaxAttemptsExceeded' })).toBe('locked');
    expect(dexcomError({ Code: 'SessionIdNotFound' })).toBe('session');
    expect(dexcomError(null)).toBe('server');
  });
  it('takes only real ids', () => {
    expect(dexcomId('1e1e1e1e-aaaa-4bbb-8ccc-123456789abc')).toBeTruthy();
    expect(dexcomId('00000000-0000-0000-0000-000000000000')).toBeNull();
    expect(dexcomId('../x?y')).toBeNull();
  });
});

describe('LibreLinkUp', () => {
  it('only builds addresses of Abbott servers', () => {
    expect(libreHost('')).toBe('https://api.libreview.io');
    expect(libreHost('EU2')).toBe('https://api-eu2.libreview.io');
    expect(libreHost('fr')).toBe('https://api-fr.libreview.io');
    for (const bad of ['evil.com/', 'e', 'eu.evil', 'x@y', 3, {}]) expect(libreHost(bad)).toBeNull();
  });
  it('follows every answer of the login', () => {
    expect(parseLibreLogin(200, { status: 2, error: { message: 'incorrect username/password' } })).toEqual({ error: 'credentials' });
    expect(parseLibreLogin(200, { status: 0, data: { redirect: true, region: 'fr' } })).toEqual({ redirect: 'fr' });
    expect(parseLibreLogin(200, { status: 4, data: { step: { type: 'tou' } } })).toEqual({ error: 'terms' });
    expect(parseLibreLogin(403, { status: 920, data: { minimumVersion: '4.20.0' } })).toEqual({ error: 'outdated' });
    expect(parseLibreLogin(429, null)).toEqual({ error: 'locked' });
    expect(parseLibreLogin(500, null)).toEqual({ error: 'server' });
    expect(parseLibreLogin(200, { status: 0, data: { user: { id: 'u1' }, authTicket: { token: 'tk', expires: 10, duration: 5 } } })).toEqual({ ticket: { token: 'tk', expires: 10_000 }, userId: 'u1' });
  });
  it('lists the people followed', () => {
    expect(parseLibrePeople({ data: [{ patientId: 'p1', firstName: 'Ana', lastName: 'B' }, { patientId: 'p2' }, {}] })).toEqual([{ id: 'p1', name: 'Ana B' }, { id: 'p2', name: '?' }]);
    expect(parseLibrePeople({ data: null })).toEqual([]);
  });
  it('reads the graph and the current value, midnight and noon included, in UTC', () => {
    const body = {
      data: {
        connection: { glucoseMeasurement: { FactoryTimestamp: '12/17/2026 1:05:00 PM', Timestamp: '12/17/2026 2:05:00 PM', ValueInMgPerDl: 151 } },
        graphData: [
          { FactoryTimestamp: '12/17/2026 12:30:00 AM', ValueInMgPerDl: 90 },
          { FactoryTimestamp: '12/17/2026 12:45:00 PM', ValueInMgPerDl: 140 },
          { FactoryTimestamp: '12/17/2026 1:04:30 PM', ValueInMgPerDl: 149 },
        ],
      },
    };
    expect(parseLibreGraph(body, NOW).map((r) => [r.at.slice(11, 16), r.value])).toEqual([['00:30', 90], ['12:45', 140], ['13:05', 151]]);
    expect(parseLibreGraph({}, NOW)).toEqual([]);
  });
});

it('the status says whose account it is, and keeps the last reading when a read brings nothing', () => {
  expect(sensorStatus('libre', undefined, '2026-12-17T12:00:00.000Z', NOW)).toMatchObject({ status: 'connected', provider: 'libre', lastReading: '2026-12-17T12:00:00.000Z' });
});
