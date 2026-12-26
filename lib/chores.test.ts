// Paris: summer time starts on 29 March 2026 and ends on 25 October 2026.
process.env.TZ = 'Europe/Paris';

import { describe, expect, it } from 'vitest';
import { assigneeOf, current, isStale, periodIndex, periodStart, peopleOn, personOf, rebase, storedFor, typedName, whoNow } from './chores';
import type { List, ListItem } from './lists';

const at = (y: number, m: number, d: number, h = 12, min = 0) => new Date(y, m - 1, d, h, min).getTime();
const list = (more: Partial<List> = {}): List => ({ id: 'l', name: 'Maison', kind: 'todo', createdAt: 1, updatedAt: 1, ...more });
const entry = (id: string, more: Partial<ListItem> = {}): ListItem => ({ id, listId: 'l', text: id, done: false, createdAt: 1, updatedAt: 1, ...more });
const DAILY = { every: 'day' } as const;
const MONDAYS = { every: 'week', day: 1 } as const;

describe('a list that starts over', () => {
  it('every day: ticked yesterday is to do today, ticked today stays done (V10)', () => {
    const l = list({ repeat: DAILY });
    const now = at(2026, 12, 26, 9);
    expect(isStale(l, entry('a', { done: true, doneAt: at(2026, 12, 25, 23, 59) }), now)).toBe(true);
    expect(isStale(l, entry('b', { done: true, doneAt: at(2026, 12, 26, 0, 0) }), now)).toBe(false);
    const shown = current(l, [entry('a', { done: true, doneAt: at(2026, 12, 25, 22), doneBy: 'u-zoe' }), entry('b', { done: true, doneAt: at(2026, 12, 26, 8) })], now);
    expect(shown.map((e) => [e.id, e.done, e.doneBy])).toEqual([['a', false, undefined], ['b', true, undefined]]);
  });

  it('every week on Monday: ticked on Sunday is back on Monday at 00:00; ticked on Monday stays done all week (V11)', () => {
    const l = list({ repeat: MONDAYS });
    const sunday = at(2026, 12, 27, 20);
    expect(periodStart(MONDAYS, at(2026, 12, 28, 0, 0))).toBe(at(2026, 12, 28, 0, 0));
    expect(isStale(l, entry('a', { done: true, doneAt: sunday }), at(2026, 12, 27, 23, 59))).toBe(false);
    expect(isStale(l, entry('a', { done: true, doneAt: sunday }), at(2026, 12, 28, 0, 0))).toBe(true);
    const monday = at(2026, 12, 28, 7);
    for (const day of [28, 29, 30, 31]) expect(isStale(l, entry('b', { done: true, doneAt: monday }), at(2026, 12, day, 23, 59))).toBe(false);
    expect(isStale(l, entry('b', { done: true, doneAt: monday }), at(2027, 1, 3, 23, 59))).toBe(false);
    expect(isStale(l, entry('b', { done: true, doneAt: monday }), at(2027, 1, 4, 0, 0))).toBe(true);
  });

  it('holds across the change to summer time and back (V11)', () => {
    // Monday 30 March 2026 follows the night the clocks went forward.
    expect(periodStart(MONDAYS, at(2026, 3, 30, 0, 30))).toBe(at(2026, 3, 30, 0, 0));
    expect(periodStart(MONDAYS, at(2026, 3, 29, 23, 30))).toBe(at(2026, 3, 23, 0, 0));
    expect(periodIndex(MONDAYS, at(2026, 3, 30, 1)) - periodIndex(MONDAYS, at(2026, 3, 29, 23))).toBe(1);
    // Monday 26 October 2026 follows the night they went back: a 25-hour Sunday.
    expect(periodStart(MONDAYS, at(2026, 10, 26, 0, 0))).toBe(at(2026, 10, 26, 0, 0));
    expect(periodIndex(MONDAYS, at(2026, 10, 26, 0, 0)) - periodIndex(MONDAYS, at(2026, 10, 25, 23, 59))).toBe(1);
    // Every day: the short and the long day are one period each.
    expect(periodIndex(DAILY, at(2026, 3, 30, 0, 0)) - periodIndex(DAILY, at(2026, 3, 29, 0, 0))).toBe(1);
    expect(periodIndex(DAILY, at(2026, 10, 26, 0, 0)) - periodIndex(DAILY, at(2026, 10, 25, 0, 0))).toBe(1);
    expect(periodStart(DAILY, at(2026, 10, 25, 23, 30))).toBe(at(2026, 10, 25, 0, 0));
  });

  it('a list that never starts over, or a finished workout session, is left as it is', () => {
    const old = entry('a', { done: true, doneAt: at(2020, 1, 1) });
    const es = [old];
    expect(current(list(), es, at(2026, 12, 26))).toBe(es);
    expect(isStale(list({ repeat: DAILY }), { ...old, session: {} as never }, at(2026, 12, 26))).toBe(false);
    // Nothing to change: the same array, so a screen doesn't redraw for nothing.
    expect(current(list({ repeat: DAILY }), [entry('b')], at(2026, 12, 26))).toEqual([entry('b')]);
  });
});

describe('who does it', () => {
  it('an account or a typed first name, as one key', () => {
    expect(personOf({ assignee: 'u-zoe' })).toBe('u-zoe');
    expect(personOf({ assigneeName: 'Mamie' })).toBe('~Mamie');
    expect(personOf({})).toBeUndefined();
    expect(assigneeOf('~Mamie')).toEqual({ assignee: undefined, assigneeName: 'Mamie' });
    expect(assigneeOf('u-zoe')).toEqual({ assignee: 'u-zoe', assigneeName: undefined });
    expect(typedName('  Marie   Claire ' + 'x'.repeat(40))).toHaveLength(30);
  });
});

describe('turns', () => {
  const people = ['u-zoe', 'u-manon', 'u-lucas'];
  const thisWeek = periodIndex(MONDAYS, at(2026, 12, 28, 9));
  const l = list({ repeat: MONDAYS, rota: { people, from: thisWeek } });
  const bath = entry('bath', { assignee: 'u-zoe' });
  const dishes = entry('dishes', { assignee: 'u-manon' });

  it('each Monday every chore moves to the next person, the same on every phone (V12)', () => {
    expect(whoNow(l, bath, at(2026, 12, 28, 9))).toBe('u-zoe');
    expect(whoNow(l, bath, at(2027, 1, 3, 23, 59))).toBe('u-zoe');
    expect(whoNow(l, bath, at(2027, 1, 4, 0, 0))).toBe('u-manon');
    expect(whoNow(l, dishes, at(2027, 1, 4, 0, 0))).toBe('u-lucas');
    expect(whoNow(l, bath, at(2027, 1, 11, 9))).toBe('u-lucas');
    expect(whoNow(l, bath, at(2027, 1, 18, 9))).toBe('u-zoe');
    // Before the turns started, it counts backwards the same way.
    expect(whoNow(l, bath, at(2026, 12, 21, 9))).toBe('u-lucas');
  });

  it('someone not in the turns, no turns, or no repeat: who it was given to', () => {
    expect(whoNow(l, entry('x', { assigneeName: 'Mamie' }), at(2027, 1, 4))).toBe('~Mamie');
    expect(whoNow(list({ repeat: MONDAYS }), bath, at(2027, 1, 4))).toBe('u-zoe');
    expect(whoNow(list({ rota: { people, from: thisWeek } }), bath, at(2027, 1, 4))).toBe('u-zoe');
  });

  it('a new order applies from the current week: each chore keeps who does it now (V12)', () => {
    const now = at(2027, 1, 5, 9);
    // This week: bath is Manon's, dishes Lucas's.
    const { rota, changed } = rebase(l, [bath, dishes], ['u-lucas', 'u-manon', 'u-zoe'], now);
    expect(rota).toEqual({ people: ['u-lucas', 'u-manon', 'u-zoe'], from: periodIndex(MONDAYS, now) });
    expect(changed.map((e) => [e.id, e.assignee])).toEqual([['bath', 'u-manon'], ['dishes', 'u-lucas']]);
    const after = { ...l, rota };
    const es = [bath, dishes].map((e) => changed.find((c) => c.id === e.id) ?? e);
    expect(es.map((e) => whoNow(after, e, now))).toEqual(['u-manon', 'u-lucas']);
    // Next week, each moves on in the new order: Manon → Zoé, Lucas → Manon.
    expect(es.map((e) => whoNow(after, e, at(2027, 1, 11, 9)))).toEqual(['u-zoe', 'u-manon']);
  });

  it('picking who does a chore this week stores whoever makes it so, under the turns', () => {
    for (const week of [at(2026, 12, 28), at(2027, 1, 4), at(2027, 1, 11), at(2027, 1, 18)])
      for (const p of people) expect(whoNow(l, entry('x', assigneeOf(storedFor(l, p, week))), week)).toBe(p);
    expect(storedFor(l, '~Mamie', at(2027, 1, 4))).toBe('~Mamie');
  });

  it('a chore given to "me" before signing in is the owner’s, in the turns too', () => {
    const LUCAS = 'u-lucas';
    const now = at(2027, 1, 5, 9);
    const mine = entry('bins', { assignee: 'me' });
    expect(whoNow(list(), mine, now, LUCAS)).toBe(LUCAS);
    const { rota } = rebase(list({ repeat: MONDAYS }), [mine, bath], ['me', 'u-zoe'], now, LUCAS);
    expect(rota?.people).toEqual([LUCAS, 'u-zoe']);
    const l2 = list({ repeat: MONDAYS, rota });
    expect([whoNow(l2, mine, now, LUCAS), whoNow(l2, mine, at(2027, 1, 12, 9), LUCAS)]).toEqual([LUCAS, 'u-zoe']);
    expect(whoNow(l2, entry('x', assigneeOf(storedFor(l2, 'me', at(2027, 1, 12, 9), LUCAS))), at(2027, 1, 12, 9), LUCAS)).toBe(LUCAS);
  });

  it('stopping turns keeps who does it this week', () => {
    const { rota, changed } = rebase(l, [bath], undefined, at(2027, 1, 5));
    expect(rota).toBeUndefined();
    expect(changed[0].assignee).toBe('u-manon');
  });

  it('who takes turns by default: the people on the list, in the order they appear', () => {
    expect(peopleOn(list(), [entry('a', { assigneeName: 'Mamie' }), entry('b', { assignee: 'u-zoe' }), entry('c', { assigneeName: 'Mamie' }), entry('d')], 0)).toEqual(['~Mamie', 'u-zoe']);
  });
});
