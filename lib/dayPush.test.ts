// The push function runs in UTC; so do these tests.
process.env.TZ = 'UTC';

import { describe, expect, it } from 'vitest';
import { cleanDayPush, DEFAULT_DAY_PUSH, type DayPushInput, planDayPushes } from './dayPush';
import type { Entry } from './diabetes';
import type { Reminder } from './reminders';

const paris = (iso: string, offset = '+01:00') => Date.parse(`${iso}${offset}`);
const pill: Reminder = { id: 'p', kind: 'custom', title: 'Comprimé', time: '08:00', everyDays: 1, enabled: true, itemId: 'i' };
// 2026-12-15 is a Tuesday, 2026-12-13 a Sunday.
const input = (p: Partial<DayPushInput>): DayPushInput => ({ now: paris('2026-12-15T21:00:30'), tz: 'Europe/Paris', lang: 'fr', prefs: null, days: null, reminders: [pill], entries: [], ...p });
const keys = (p: Partial<DayPushInput>) => planDayPushes(input(p)).map((x) => x.key);

describe('the choice', () => {
  it('defaults to both on, the evening one at 21:00', () => {
    expect(cleanDayPush(null)).toBeNull();
    expect(cleanDayPush({})).toEqual(DEFAULT_DAY_PUSH);
    expect(cleanDayPush({ evening: false, time: '25:00', weekly: false })).toEqual({ evening: false, time: '21:00', weekly: false });
    expect(cleanDayPush({ time: '20:30' })).toEqual({ evening: true, time: '20:30', weekly: true });
  });
});

describe('the evening push', () => {
  it('comes at 21:00 Paris time, not at 21:00 UTC', () => {
    expect(planDayPushes(input({}))).toEqual([{ key: 'day:close:2026-12-15', title: 'Clôturer la journée ?', body: "Un coup d’œil à ce qui a été fait aujourd’hui.", url: '/' }]);
    expect(keys({ now: paris('2026-12-15T20:59:00') })).toEqual([]);
  });

  it('follows the time the person picked, and can be switched off', () => {
    expect(keys({ prefs: { evening: true, time: '20:15', weekly: true }, now: paris('2026-12-15T20:16:00') })).toEqual(['day:close:2026-12-15']);
    expect(keys({ prefs: { evening: false, time: '21:00', weekly: true } })).toEqual([]);
  });

  it('stays quiet once the day is closed, or when nothing happened or was planned', () => {
    expect(keys({ days: { closed: ['2026-12-15'] } })).toEqual([]);
    expect(keys({ days: { closed: ['2026-12-14'] } })).toEqual(['day:close:2026-12-15']);
    expect(keys({ reminders: [] })).toEqual([]);
    expect(keys({ reminders: [{ ...pill, enabled: false }] })).toEqual([]);
    // A glucose reading at 00:30 Paris is the 15th there, the 14th in UTC.
    const e: Entry = { id: 'e', at: new Date(paris('2026-12-15T00:30:00')).toISOString(), kind: 'glucose', value: 110 };
    expect(keys({ reminders: [], entries: [e] })).toEqual(['day:close:2026-12-15']);
    const yesterday: Entry = { ...e, at: new Date(paris('2026-12-14T23:30:00')).toISOString() };
    expect(keys({ reminders: [], entries: [yesterday] })).toEqual([]);
  });

  it('waits for the end of quiet hours, and never comes after midnight', () => {
    const alerts = { quiet: { from: '20:30', to: '21:30' } };
    expect(keys({ alerts })).toEqual([]);
    expect(keys({ alerts, now: paris('2026-12-15T21:31:00') })).toEqual(['day:close:2026-12-15']);
    const late = { evening: true, time: '23:00', weekly: true };
    expect(keys({ prefs: late, now: paris('2026-12-15T23:59:00') })).toEqual(['day:close:2026-12-15']);
    expect(keys({ prefs: late, now: paris('2026-12-16T00:01:00') })).toEqual([]);
  });

  it('keeps to the wall clock across the clock changes', () => {
    // Summer time: Paris is UTC+2, so 21:00 there is 19:00 UTC.
    expect(keys({ now: paris('2026-07-15T21:00:30', '+02:00') })).toEqual(['day:close:2026-07-15']);
    expect(keys({ now: Date.parse('2026-07-15T20:00:30Z') })).toEqual(['day:close:2026-07-15']);
    expect(keys({ now: Date.parse('2026-07-15T18:59:30Z') })).toEqual([]);
    // The days the clock changes (2026-03-29 and 2026-10-25, Sundays), at 21:00 local.
    const prefs = { ...DEFAULT_DAY_PUSH, weekly: false };
    expect(keys({ prefs, now: Date.parse('2026-03-29T19:00:30Z') })).toEqual(['day:close:2026-03-29']);
    expect(keys({ prefs, now: Date.parse('2026-03-29T18:59:30Z') })).toEqual([]);
    expect(keys({ prefs, now: Date.parse('2026-10-25T20:00:30Z') })).toEqual(['day:close:2026-10-25']);
    expect(keys({ prefs, now: Date.parse('2026-10-25T19:59:30Z') })).toEqual([]);
  });

  it('comes at 02:30 local on the night that skips it, at 03:00', () => {
    const night = { evening: true, time: '02:30', weekly: false };
    // 2026-03-29 in Paris: 01:59 UTC+1 is followed by 03:00 UTC+2 (01:00 UTC).
    expect(keys({ prefs: night, now: Date.parse('2026-03-29T00:59:00Z') })).toEqual([]);
    expect(keys({ prefs: night, now: Date.parse('2026-03-29T01:00:30Z') })).toEqual(['day:close:2026-03-29']);
  });

  it('works in another time zone', () => {
    // New York, 21:00 EST is 02:00 UTC the next day.
    expect(keys({ tz: 'America/New_York', now: Date.parse('2026-12-16T02:00:30Z') })).toEqual(['day:close:2026-12-15']);
    expect(keys({ tz: 'America/New_York', now: Date.parse('2026-12-15T21:00:30Z') })).toEqual([]);
  });
});

describe('the weekly push', () => {
  it('comes on Sunday at 18:00 and opens the week', () => {
    const sunday = (iso: string) => planDayPushes(input({ reminders: [], now: paris(iso) }));
    expect(sunday('2026-12-13T18:00:30')).toEqual([{ key: 'day:week:2026-12-13', title: 'Votre semaine', body: 'Les 7 derniers jours, en un coup d’œil.', url: '/week' }]);
    expect(sunday('2026-12-13T17:59:30')).toEqual([]);
    expect(sunday('2026-12-13T21:30:00')).toEqual([]);
    expect(planDayPushes(input({ reminders: [], now: paris('2026-12-15T18:00:30') }))).toEqual([]);
  });

  it('is Sunday where the person is, even when it is Monday in UTC', () => {
    // Auckland, 18:00 on Sunday is 05:00 UTC on Sunday (UTC+13 in December).
    expect(keys({ reminders: [], tz: 'Pacific/Auckland', now: Date.parse('2026-12-13T05:00:30Z') })).toEqual(['day:week:2026-12-13']);
    // Los Angeles, 18:00 Sunday is 02:00 UTC Monday.
    expect(keys({ reminders: [], tz: 'America/Los_Angeles', now: Date.parse('2026-12-14T02:00:30Z') })).toEqual(['day:week:2026-12-13']);
  });

  it('can be switched off, and speaks English', () => {
    const now = paris('2026-12-13T18:05:00');
    expect(keys({ reminders: [], now, prefs: { ...DEFAULT_DAY_PUSH, weekly: false } })).toEqual([]);
    expect(planDayPushes(input({ reminders: [], now, lang: 'en' }))[0].title).toBe('Your week');
  });
});
