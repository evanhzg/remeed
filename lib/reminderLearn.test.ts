import { describe, expect, it } from 'vitest';
import type { Entry } from './diabetes';
import { CHECK_IN, type Reminder } from './reminders';
import { clockGap, cleanLearn, completions, decline, findHabit, learnable, LEARN, logDone, offerFor, offsets, unlogSince, wallOf } from './reminderLearn';

/** A wall-clock time in a zone, as epoch ms (found by search: no library, DST-proof). */
function at(tz: string, day: string, time: string): number {
  const [y, m, d] = day.split('-').map(Number);
  const [hh, mm] = time.split(':').map(Number);
  const want = { day: Math.round(Date.UTC(y, m - 1, d) / 86_400_000), minute: hh * 60 + mm };
  // Start from UTC and walk the offset in (at most two steps outside a DST gap).
  let guess = Date.UTC(y, m - 1, d, hh, mm);
  for (let i = 0; i < 3; i++) {
    const w = wallOf(guess, tz);
    const diff = (want.day - w.day) * 1440 + (want.minute - w.minute);
    if (diff === 0) return guess;
    guess += diff * 60_000;
  }
  return guess;
}

const addDays = (day: string, n: number) => new Date(Date.UTC(+day.slice(0, 4), +day.slice(5, 7) - 1, +day.slice(8, 10) + n)).toISOString().slice(0, 10);

/** One completion a day at these times, ending on `last` (oldest first). */
const days = (tz: string, last: string, times: string[]) => times.map((t, i) => at(tz, addDays(last, i - times.length + 1), t));

const PARIS = 'Europe/Paris';
const pill: Reminder = { id: 'r1', kind: 'custom', title: 'Comprimé', time: '09:00', everyDays: 1, enabled: true, itemId: 'i1', uses: 1 };
const nowParis = at(PARIS, '2026-12-18', '12:00');

describe('which reminders learn', () => {
  it('only daily reminders with a time', () => {
    expect(learnable(pill)).toBe(true);
    expect(learnable({ ...pill, everyDays: undefined })).toBe(true);
    expect(learnable({ ...pill, everyDays: 2 })).toBe(false);
    expect(learnable({ ...pill, enabled: false })).toBe(false);
    expect(learnable({ ...pill, time: undefined })).toBe(false);
    expect(learnable({ ...pill, kind: 'appointment', at: '2026-12-20T09:00:00.000Z' })).toBe(false);
    expect(learnable({ ...pill, kind: 'change' })).toBe(false);
  });
  it('not a glucose check, nor the evening check-in', () => {
    expect(learnable({ ...pill, kind: 'check' })).toBe(false);
    expect(learnable({ ...pill, preset: CHECK_IN })).toBe(false);
    expect(learnable({ ...pill, kind: 'basal' })).toBe(true);
  });
});

describe('a steady habit', () => {
  const steady = days(PARIS, '2026-12-18', ['09:18', '09:22', '09:20', '09:25', '09:15', '09:21', '09:19']);

  it('is found after 7 days near the same time, at least 15 min from the one set', () => {
    expect(findHabit(pill, steady, nowParis, PARIS)).toEqual({ time: '09:20', shift: 20, count: 7, near: 7 });
  });

  it('needs 7 occurrences', () => {
    expect(findHabit(pill, steady.slice(1), nowParis, PARIS)).toBeNull();
  });

  it('counts one per day: three taps on one day are one occurrence', () => {
    const six = steady.slice(1);
    const sameDay = [at(PARIS, '2026-12-18', '09:40'), at(PARIS, '2026-12-18', '09:45')];
    expect(findHabit(pill, [...six, ...sameDay], nowParis, PARIS)).toBeNull();
  });

  it('ignores a habit within 15 min of the time set', () => {
    const near = days(PARIS, '2026-12-18', ['09:10', '09:12', '09:14', '09:08', '09:11', '09:13', '09:09']);
    expect(findHabit(pill, near, nowParis, PARIS)).toBeNull();
  });

  it('needs most of them near their median: scattered times are no habit', () => {
    const scattered = days(PARIS, '2026-12-18', ['09:30', '11:00', '08:00', '09:35', '13:00', '07:10', '09:40']);
    expect(findHabit(pill, scattered, nowParis, PARIS)).toBeNull();
  });

  it('a few odd days do not break it, nor pull the usual time', () => {
    const mostly = days(PARIS, '2026-12-18', ['09:20', '09:20', '12:30', '09:25', '09:15', '09:20', '09:20', '06:00', '09:20']);
    expect(findHabit(pill, mostly, nowParis, PARIS)).toMatchObject({ time: '09:20', count: 9, near: 7 });
  });

  it('works earlier too, and rounds to 5 min', () => {
    const early = days(PARIS, '2026-12-18', ['08:31', '08:33', '08:29', '08:32', '08:34', '08:30', '08:33']);
    expect(findHabit(pill, early, nowParis, PARIS)).toMatchObject({ time: '08:30', shift: -30 });
  });

  it('only looks at recent days, and at the last 14 of them', () => {
    const old = days(PARIS, '2026-11-20', ['09:20', '09:20', '09:20', '09:20', '09:20', '09:20', '09:20']);
    expect(findHabit(pill, old, nowParis, PARIS)).toBeNull();
    // 14 days on time, after 7 old late ones: the old ones fall out.
    const shifted = [...days(PARIS, '2026-12-04', Array(7).fill('09:40')), ...days(PARIS, '2026-12-18', Array(14).fill('09:00'))];
    expect(offsets('09:00', shifted, nowParis, PARIS)).toHaveLength(LEARN.KEEP);
    expect(findHabit(pill, shifted, nowParis, PARIS)).toBeNull();
  });

  it('never counts what is in the future', () => {
    const future = days(PARIS, '2026-12-25', Array(7).fill('09:20'));
    expect(findHabit(pill, future, nowParis, PARIS)).toBeNull();
  });
});

describe('midnight', () => {
  const late: Reminder = { ...pill, time: '23:30' };
  const now = at(PARIS, '2026-12-18', '12:00');

  it('a dose just past midnight answers the evening ring of the day before', () => {
    const times = days(PARIS, '2026-12-18', ['00:15', '00:10', '00:20', '00:15', '00:12', '00:18', '00:15']);
    expect(offsets('23:30', times, now, PARIS)).toEqual([45, 40, 50, 45, 42, 48, 45]);
    expect(findHabit(late, times, now, PARIS)).toMatchObject({ time: '00:15', shift: 45 });
  });

  it('a ring just after midnight, done just before, is done early', () => {
    const r = { ...pill, time: '00:10' };
    const times = days(PARIS, '2026-12-17', ['23:40', '23:45', '23:40', '23:35', '23:40', '23:42', '23:38']);
    expect(findHabit(r, times, now, PARIS)).toMatchObject({ time: '23:40', shift: -30 });
  });

  it('days that straddle midnight are still one per day', () => {
    const times = [...days(PARIS, '2026-12-18', ['23:50', '23:55', '23:52', '23:58', '23:51', '23:56', '23:54']), at(PARIS, '2026-12-18', '00:05')];
    // The 00:05 of the 18th answers the ring of the 17th, already answered at 23:55: it is a second tap.
    expect(offsets('23:30', times, at(PARIS, '2026-12-19', '08:00'), PARIS)).toHaveLength(7);
  });
});

describe('daylight saving', () => {
  it('the night clocks go forward (Paris, 29 March) changes nothing', () => {
    const times = days(PARIS, '2026-04-02', ['09:20', '09:20', '09:20', '09:20', '09:20', '09:20', '09:20']);
    expect(offsets('09:00', times, at(PARIS, '2026-04-02', '12:00'), PARIS)).toEqual(Array(7).fill(20));
  });

  it('the night clocks go back (Paris, 25 October) changes nothing', () => {
    const times = days(PARIS, '2026-10-28', Array(7).fill('21:40'));
    expect(findHabit({ time: '21:00' }, times, at(PARIS, '2026-10-28', '22:00'), PARIS)).toMatchObject({ time: '21:40', shift: 40 });
  });

  it('a ring in the hour that repeats, or the one that is skipped', () => {
    // 02:30 happens twice on 25 October and not at all on 29 March: the wall clock is what counts.
    const back = days(PARIS, '2026-10-28', Array(7).fill('02:50'));
    expect(findHabit({ time: '02:30' }, back, at(PARIS, '2026-10-28', '12:00'), PARIS)).toMatchObject({ time: '02:50' });
    const fwd = days(PARIS, '2026-04-01', Array(7).fill('03:00'));
    expect(findHabit({ time: '02:30' }, fwd, at(PARIS, '2026-04-01', '12:00'), PARIS)).toMatchObject({ time: '03:00', shift: 30 });
  });

  it('the US switch on its own date too (New York, 8 March)', () => {
    const ny = 'America/New_York';
    const times = days(ny, '2026-03-11', Array(7).fill('07:35'));
    expect(findHabit({ time: '07:00' }, times, at(ny, '2026-03-11', '20:00'), ny)).toMatchObject({ time: '07:35' });
  });
});

describe('time zones', () => {
  it('reads the habit on the wall clock of the zone', () => {
    for (const tz of ['Asia/Kolkata', 'Pacific/Auckland', 'America/Los_Angeles', 'UTC']) {
      const times = days(tz, '2026-12-18', Array(7).fill('20:25'));
      expect(findHabit({ time: '20:00' }, times, at(tz, '2026-12-18', '22:00'), tz)).toMatchObject({ time: '20:25', shift: 25 });
    }
  });

  it('the same moments mean another hour elsewhere', () => {
    const times = days(PARIS, '2026-12-18', Array(7).fill('09:20'));
    // 09:20 in Paris is 13:50 in Kolkata.
    expect(findHabit(pill, times, nowParis, 'Asia/Kolkata')).toMatchObject({ time: '13:50', shift: 290 });
  });

  it('defaults to the device’s own clock', () => {
    const times = Array.from({ length: 7 }, (_, i) => new Date(2026, 11, 12 + i, 9, 20).getTime());
    expect(findHabit(pill, times, new Date(2026, 11, 18, 12).getTime())).toMatchObject({ time: '09:20' });
  });
});

describe('where completions come from', () => {
  const moves = [
    { reminderId: 'r1', reason: 'use', at: 1 },
    { reminderId: 'r2', reason: 'use', at: 2 },
    { reminderId: 'r1', reason: 'restock', at: 3 },
  ];
  const e = (over: Partial<Entry>) => ({ id: 'e', at: '2026-12-18T20:00:00.000Z', kind: 'insulin', insulin: 'basal', value: 0, ...over }) as Entry;

  it('its own log and its stock moves', () => {
    expect(completions({ ...pill, doneLog: ['2026-12-18T08:20:00.000Z', 'nope'] }, { moves })).toEqual([Date.parse('2026-12-18T08:20:00.000Z'), 1]);
  });

  it('the long-acting doses logged by hand, never a pump’s own', () => {
    const entries = [e({}), e({ auto: true }), e({ insulin: 'rapid' }), e({ kind: 'glucose' })];
    expect(completions({ id: 'b', kind: 'basal' }, { entries })).toEqual([Date.parse('2026-12-18T20:00:00.000Z')]);
    expect(completions({ id: 'c', kind: 'custom' }, { entries })).toEqual([]);
  });

  it('the log keeps the last 14, in order, once each', () => {
    let log: string[] | undefined;
    for (let i = 20; i >= 0; i--) log = logDone(log, Date.UTC(2026, 11, 18 - i, 8));
    log = logDone(log, Date.UTC(2026, 11, 18, 8));
    expect(log).toHaveLength(LEARN.KEEP);
    expect(log![0]).toBe('2026-12-05T08:00:00.000Z');
    expect(log!.at(-1)).toBe('2026-12-18T08:00:00.000Z');
  });

  it('"not yet" takes back what was logged since', () => {
    const log = ['2026-12-17T08:00:00.000Z', '2026-12-18T08:00:00.000Z'];
    expect(unlogSince(log, Date.UTC(2026, 11, 18))).toEqual(['2026-12-17T08:00:00.000Z']);
    expect(unlogSince(log, Date.UTC(2026, 11, 1))).toBeUndefined();
    expect(unlogSince(undefined, 0)).toBeUndefined();
  });
});

describe('the offer, and "Non merci"', () => {
  const steady = days(PARIS, '2026-12-18', Array(7).fill('09:20'));

  it('is made on a learnable reminder only', () => {
    expect(offerFor(pill, steady, nowParis, undefined, PARIS)).toMatchObject({ time: '09:20' });
    expect(offerFor({ ...pill, kind: 'check' }, steady, nowParis, undefined, PARIS)).toBeNull();
    expect(offerFor({ ...pill, everyDays: 3 }, steady, nowParis, undefined, PARIS)).toBeNull();
  });

  it('once declined, stays away while the habit is the same', () => {
    const no = decline(null, 'r1', { time: '09:20' }, '09:00').declined.r1;
    expect(offerFor(pill, steady, nowParis, no, PARIS)).toBeNull();
    const drift = days(PARIS, '2026-12-18', Array(7).fill('09:35'));
    expect(offerFor(pill, drift, nowParis, no, PARIS)).toBeNull();
  });

  it('comes back when the habit moves on, or the time set was changed', () => {
    const no = decline(null, 'r1', { time: '09:20' }, '09:00').declined.r1;
    const later = days(PARIS, '2026-12-18', Array(7).fill('09:45'));
    expect(offerFor(pill, later, nowParis, no, PARIS)).toMatchObject({ time: '09:45' });
    expect(offerFor({ ...pill, time: '08:30' }, steady, nowParis, no, PARIS)).toMatchObject({ time: '09:20' });
  });

  it('after moving the reminder, there is nothing more to offer', () => {
    expect(offerFor({ ...pill, time: '09:20' }, steady, nowParis, undefined, PARIS)).toBeNull();
  });

  it('dial distance goes round midnight', () => {
    expect(clockGap('23:50', '00:10')).toBe(20);
    expect(clockGap('09:00', '21:00')).toBe(720);
    expect(clockGap('9h', '10:00')).toBeNull();
  });
});

describe('the synced record', () => {
  it('keeps what is valid', () => {
    expect(cleanLearn({ declined: { a: { time: '09:20', from: '09:00' }, b: { time: '25:00', from: '09:00' }, c: 'x', [`${'x'.repeat(65)}`]: { time: '09:20', from: '09:00' } } })).toEqual({
      declined: { a: { time: '09:20', from: '09:00' } },
    });
  });
  it('is nothing when unreadable', () => {
    expect(cleanLearn(null)).toBeNull();
    expect(cleanLearn({ declined: [] })).toBeNull();
    expect(cleanLearn('x')).toBeNull();
  });
  it('declining adds to what was there', () => {
    const one = decline(null, 'a', { time: '09:20' }, '09:00');
    expect(decline(one, 'b', { time: '21:40' }, '21:00')).toEqual({ declined: { a: { time: '09:20', from: '09:00' }, b: { time: '21:40', from: '21:00' } } });
  });
});
