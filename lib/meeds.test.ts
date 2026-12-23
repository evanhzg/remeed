import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { type Account, balance, byDay, canSpend, cleanAccount, cleanMeeds, earned, EMPTY_MEEDS, fold, history, type History, keep, KINDS, type Meeds, merge, unlockedUntil, unsent } from './meeds';
import type { Reminder } from './reminders';
import type { Step } from './goals';
import { lookOf, parseSaved } from './look';
import { PIECE_COST, PIECE_KINDS, PIECES } from './pieces';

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

/** A colour set opened for 30 days, as could be done before meeds came with remeed design. */
const withLook = (m: Meeds, what: 'lagon' | 'prune'): Meeds => ({ ...m, spent: [...m.spent, { at: new Date(NOW).toISOString(), what, cost: 60, until: new Date(NOW + 30 * 86_400_000).toISOString() }] });

describe('spending', () => {
  it('still counts a colour set opened before, and lets it run to its end', () => {
    const m = withLook(rich(21), 'lagon');
    expect(balance(m, [])).toBe(3);
    expect(unlockedUntil(m, 'lagon', NOW)).toBe(m.spent[0].until);
    expect(unlockedUntil(m, 'prune', NOW)).toBeNull();
    expect(unlockedUntil(m, 'lagon', NOW + 31 * 86_400_000)).toBeNull();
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
  expect([canSpend(rich(9), []), canSpend(rich(10), [])]).toEqual([false, true]);
  const shapes = PIECES.mark.map((id) => ({ id, at: '2026-12-01T00:00:00Z', cost: 0 }));
  expect(canSpend(rich(10), shapes)).toBe(false);
});

describe("the account's count", () => {
  const D = (n: number) => new Date(NOW - n * 86_400_000).toISOString().slice(0, 10);
  const account = (patch: Partial<Account> = {}): Account => ({ user: 'u', stored: true, days: {}, extra: 0, opened: [], ...patch });

  it('adds what another device or a gift brought, never the same day twice', () => {
    const here = rich(2); // 3 today, 3 yesterday
    expect(balance(here, [], account())).toBe(6);
    expect(balance(here, [], account({ days: { [D(0)]: '0001', [D(1)]: '2001', [D(9)]: '5531' }, extra: 40 }))).toBe(3 + 5 + 16 + 40);
    expect(byDay(here, account({ days: { [D(9)]: '5531' } })).map((d) => d.total)).toEqual([3, 3, 16]);
  });

  it('pays for each thing once: the pieces of both sides, and colour sets by whoever counts the days', () => {
    const trefle = { id: 'trefle', at: '2026-12-01T00:00:00Z', cost: 30 };
    const m = withLook(rich(40), 'lagon');
    expect(balance(m, [trefle], account({ extra: -60, opened: [trefle] }))).toBe(120 - 60 - 30);
    expect(balance(m, [trefle], account({ extra: 10, stored: false }))).toBe(120 - 60 - 30 + 10);
    expect(canSpend(rich(10), [], account({ opened: PIECES.mark.map((id) => ({ ...trefle, id, cost: 0 })) }))).toBe(false);
  });

  it('sends only the days the server knows less of, as numbers', () => {
    const m = earn({ steps: [step('secret')], closed: [D(0), D(1)] });
    expect(unsent(m, null, NOW)).toEqual({ [D(0)]: '0101', [D(1)]: '0001' });
    expect(unsent(m, account({ days: { [D(0)]: '0100', [D(1)]: '5001' } }), NOW)).toEqual({ [D(0)]: '0101' });
    expect(unsent(earn({ closed: [D(398), D(500)] }), null, NOW)).toEqual({ [D(398)]: '0001' });
  });

  it('reads any answer', () => {
    expect(cleanAccount({ plan: false }, 'u')).toBeNull();
    expect(cleanAccount(null)).toBeNull();
    expect(cleanAccount({ plan: true, stored: true, balance: 3, days: { [D(0)]: '0001', x: '0001', [D(1)]: 'no' }, extra: 5, opened: [{ id: 'coeur', at: '2026-12-01T00:00:00+00:00', cost: 30 }, {}] }, 'u')).toEqual({
      user: 'u', stored: true, days: { [D(0)]: '0001' }, extra: 5, opened: [{ id: 'coeur', at: '2026-12-01T00:00:00+00:00', cost: 30 }],
    });
  });

  it('has the same limits and prices as the server', () => {
    const sql = readFileSync('supabase/migrations/20270107000000_meeds.sql', 'utf8');
    expect(['reminders', 'steps', 'checkins', 'closed'].map((c) => +new RegExp(`check \\(${c} between 0 and (\\d)`).exec(sql)![1])).toEqual([KINDS.r.cap, KINDS.s.cap, KINDS.c.cap, KINDS.d.cap]);
    expect(sql).toContain(`reminders + steps + checkins + ${KINDS.d.each} * closed`);
    for (const k of PIECE_KINDS) expect(sql).toContain(`when p_piece in (${PIECES[k].map((id) => `'${id}'`).join(', ')}) then ${PIECE_COST[k]}`);
  });
});

describe('two devices', () => {
  it('puts both together without counting twice', () => {
    const a = earn({ steps: [step('s1'), step('s2')] });
    const b = earn({ steps: [step('s1', { doneAt: at('2026-12-16T10:00:00') }), step('s3')] });
    const m = merge(a, b);
    expect(earned(m)).toBe(3);
    expect(m.kept['s:s1']).toBe('2026-12-16');
    expect(merge(m, m)).toEqual(m);
    const spent = withLook(rich(21), 'prune');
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
