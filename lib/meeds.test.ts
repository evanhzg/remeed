import { describe, expect, it } from 'vitest';
import { balance, byDay, canSpend, cleanMeeds, COST, earned, EMPTY_MEEDS, fold, history, type History, keep, merge, unlock, unlockedUntil } from './meeds';
import type { Reminder } from './reminders';
import type { Step } from './goals';
import { lookOf, parseSaved } from './look';
import { PIECES } from './pieces';

const at = (s: string) => Date.parse(s);
const NOW = at('2026-12-18T12:00:00');
const base: History = { reminders: [], moves: [], entries: [], steps: [], tracks: [], closed: [], actor: 'me', now: NOW };
const reminder = (id: string, patch: Partial<Reminder> = {}): Reminder => ({ id, kind: 'custom', title: 'x', enabled: true, time: '08:00', everyDays: 1, ...patch });
const step = (id: string, patch: Partial<Step> = {}): Step => ({ id, goalId: 'g', title: 'x', kind: 'check', done: true, doneAt: NOW, createdAt: 0, updatedAt: 0, ...patch });
const earn = (h: Partial<History>) => keep(EMPTY_MEEDS, history({ ...base, ...h }));
/** n closed days: 3 meeds each. */
const rich = (n: number) => earn({ closed: Array.from({ length: n }, (_, i) => new Date(NOW - i * 86_400_000).toISOString().slice(0, 10)) });

describe('earning', () => {
  it('counts each thing done, once', () => {
    const m = earn({
      reminders: [reminder('a', { lastDone: '2026-12-18T08:05:00' })],
      moves: [{ reason: 'use', reminderId: 'a', at: at('2026-12-18T08:05:00') }, { reason: 'use', reminderId: 'a', at: at('2026-12-17T08:05:00') }, { reason: 'restock', at: NOW }],
      steps: [step('s1'), step('s2', { done: false, doneAt: undefined })],
      tracks: [{ id: 'c1', kind: 'check', at: '2026-12-18T09:00:00', values: {} }],
      closed: ['2026-12-17'],
    });
    expect(earned(m)).toBe(1 + 1 + 1 + 1 + 3);
    expect(keep(m, history({ ...base, steps: [step('s1')] }))).toBe(m);
  });

  it('caps a day', () => {
    const reminders = Array.from({ length: 9 }, (_, i) => reminder(`r${i}`, { lastDone: '2026-12-18T08:00:00' }));
    const steps = Array.from({ length: 9 }, (_, i) => step(`s${i}`));
    expect(byDay(earn({ reminders, steps }))).toEqual([{ day: '2026-12-18', total: 10, r: 5, s: 5, c: 0, d: 0 }]);
  });

  it('counts a reminder answered by the log, but not a skipped one', () => {
    const check = reminder('k', { kind: 'check' });
    expect(earned(earn({ reminders: [check], entries: [{ id: 'e', at: '2026-12-18T08:10:00', kind: 'glucose', value: 110 }] }))).toBe(1);
    expect(earned(earn({ reminders: [reminder('z', { later: { day: '2026-12-18' } })] }))).toBe(0);
  });

  it('leaves out steps ticked by someone else and days still to come', () => {
    expect(earned(earn({ steps: [step('s', { doneBy: 'other' })], closed: ['2027-01-01', 'nonsense'] }))).toBe(0);
  });

  it('never takes a meed back', () => {
    const m = earn({ steps: [step('s1')] });
    expect(earned(keep(m, history(base)))).toBe(1);
  });
});

describe('spending', () => {
  it('opens a colour set for 30 days', () => {
    expect(unlock(rich(19), 'lagon', NOW)).toBeNull();
    const m = unlock(rich(21), 'lagon', NOW)!;
    expect(balance(m, [])).toBe(63 - COST);
    // What the pieces cost is not there to spend twice.
    expect(unlock(rich(21), 'lagon', NOW, [{ id: 'trefle', at: '2026-12-01T00:00:00Z', cost: 30 }])).toBeNull();
    expect(unlockedUntil(m, 'lagon', NOW)).toBe(m.spent[0].until);
    expect(unlockedUntil(m, 'prune', NOW)).toBeNull();
    expect(unlockedUntil(m, 'lagon', NOW + 31 * 86_400_000)).toBeNull();
    expect(unlock(m, 'lagon', NOW)).toBeNull();
    expect(unlock(rich(41), 'encre', NOW)).toBeNull();
  });

  it('draws an open look like the plan does, and keeps the choice after', () => {
    const saved = parseSaved(JSON.stringify({ look: { colors: 'lagon', titles: 'machine' }, plan: null, unlocked: [{ colors: 'lagon', until: new Date(NOW + 1000).toISOString() }, { colors: 'bad' }] }));
    expect(lookOf(saved, NOW).titles).toBe('machine');
    expect(lookOf(saved, NOW + 2000).colors).toBe('encre');
    expect(saved.look?.colors).toBe('lagon');
    expect(lookOf({ ...saved, look: { ...saved.look!, colors: 'prune' } }, NOW).colors).toBe('encre');
  });
});

it('says when there is something to spend them on', () => {
  // 30 opens a shape with the plan; without it, a colour set takes 60.
  expect([canSpend(rich(10), [], true, NOW), canSpend(rich(10), [], false, NOW)]).toEqual([true, false]);
  expect([canSpend(rich(9), [], true, NOW), canSpend(rich(20), [], false, NOW)]).toEqual([false, true]);
  const shapes = PIECES.mark.map((id) => ({ id, at: '2026-12-01T00:00:00Z', cost: 0 }));
  expect(canSpend(rich(10), shapes, true, NOW)).toBe(false);
});

describe('two devices', () => {
  it('puts both together without counting twice', () => {
    const a = earn({ steps: [step('s1'), step('s2')] });
    const b = earn({ steps: [step('s1', { doneAt: at('2026-12-16T10:00:00') }), step('s3')] });
    const m = merge(a, b);
    expect(earned(m)).toBe(3);
    expect(m.kept['s:s1']).toBe('2026-12-16');
    expect(merge(m, m)).toEqual(m);
    const spent = unlock(rich(21), 'prune', NOW)!;
    expect(merge(spent, spent).spent).toHaveLength(1);
  });

  it('reads anything saved', () => {
    expect(cleanMeeds(null)).toEqual(EMPTY_MEEDS);
    expect(cleanMeeds({ spent: [{ what: 'x' }, null], kept: { 'q:1': '2026-12-18', 's:1': 'no', 's:2': '2026-12-18' } })).toEqual({ spent: [], kept: { 's:2': '2026-12-18' } });
  });
});

describe('closing old days', () => {
  const DAY = 86_400_000;
  const long = (n: number) =>
    keep(EMPTY_MEEDS, Array.from({ length: n }, (_, i) => new Date(NOW - i * DAY).toISOString().slice(0, 10)).flatMap((day) => [...Array.from({ length: 12 }, (_, k) => ({ key: `r:reminder-with-an-id-${k}:${day}`, day })), { key: `d:${day}`, day }]));

  it('takes nothing back and shows the same days', () => {
    const m = long(100);
    const f = fold(m, NOW);
    expect(earned(f)).toBe(earned(m));
    expect(byDay(f)).toEqual(byDay(m));
    expect(Object.values(f.kept).every((d) => d > f.folded!.until)).toBe(true);
    expect(fold(f, NOW)).toBe(f);
    expect(cleanMeeds(JSON.parse(JSON.stringify(f)))).toEqual(f);
  });
  it('stays far under the 64 KB of a record, for years', () => {
    expect(JSON.stringify(long(365)).length).toBeGreaterThan(64_000);
    expect(JSON.stringify(fold(long(3 * 365), NOW)).length).toBeLessThan(45_000);
  });
  it('does not count again what the stores still remember of a closed day', () => {
    const old = step('s1', { doneAt: NOW - 60 * DAY });
    const f = fold(earn({ steps: [old] }), NOW);
    expect(earned(f)).toBe(1);
    expect(keep(f, history({ ...base, steps: [old] }))).toBe(f);
  });
  it('merges with a device that has not closed them, either way, as often as it likes', () => {
    const m = long(100);
    const f = fold(m, NOW);
    for (const x of [merge(f, m), merge(m, f), merge(merge(f, m), f), merge(f, fold(m, NOW - 20 * DAY))]) {
      expect(earned(x)).toBe(earned(m));
      expect(x).toEqual(f);
    }
  });
  it('keeps the meeds of a device that was away', () => {
    const f = fold(long(100), NOW);
    const away = keep(EMPTY_MEEDS, [{ key: 'c:x', day: new Date(NOW - 50 * DAY).toISOString().slice(0, 10) }]);
    expect(earned(merge(f, away))).toBe(earned(f) + 1);
  });
  it('drops what is not a count', () => {
    expect(cleanMeeds({ folded: { until: 'x', days: {} } }).folded).toBeUndefined();
    expect(cleanMeeds({ folded: { until: '2026-10-01', days: { '2026-09': '91010000', '2026-08': '1', z: '1111' } } }).folded!.days).toEqual({ '2026-09': '51010000' });
  });
  it('remembers by month how often each reminder was done, the same whichever device closed first', () => {
    const m = long(100);
    const count = (x: typeof m, id: string) => Object.values(x.folded?.done ?? {}).reduce((n, by) => n + (by[id] ?? 0), 0) + Object.keys(x.kept).filter((k) => k.startsWith(`r:${id}:`)).length;
    const late = fold(m, NOW);
    const early = fold(m, NOW - 20 * DAY);
    expect(count(late, 'reminder-with-an-id-3')).toBe(100);
    for (const x of [fold(early, NOW), merge(early, late), merge(late, early), merge(merge(m, early), late), merge(merge(late, early), early)]) {
      expect(count(x, 'reminder-with-an-id-3')).toBe(100);
      expect(x).toEqual(late);
    }
    expect(cleanMeeds({ folded: { until: '2026-10-01', days: {}, done: { '2026-09': { a: 4, b: -1, c: 40 }, x: { a: 1 } } } }).folded!.done).toEqual({ '2026-09': { a: 4 } });
  });
});
