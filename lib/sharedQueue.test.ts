import { describe, expect, it } from 'vitest';
import type { ListItem } from './lists';
import { cleanQueue, enqueue, keyOf, nextUp, refuseFor, settle, unsent, verdict, wake, wakeAt, type Waiting, withWaiting } from './sharedQueue';

const ME = 'u-manon';
const LUCAS = 'u-lucas';
const entry = (id: string, more: Partial<ListItem> = {}): ListItem => ({ id, listId: 'l', text: id, done: false, createdAt: 1, updatedAt: 1, ...more });

describe('changes waiting for a shared list', () => {
  it('one waits per entry: a newer change replaces the older and goes last', () => {
    let q = enqueue([], ME, LUCAS, entry('Lait', { done: true }), 1);
    q = enqueue(q, ME, LUCAS, entry('Pain'), 2);
    q = enqueue(q, ME, LUCAS, entry('Lait', { done: false }), 3);
    expect(q.map((w) => [w.entry.id, w.entry.done])).toEqual([['Pain', false], ['Lait', false]]);
    expect(nextUp(q, ME, 10)?.entry.id).toBe('Pain');
  });

  it('only the change that was sent leaves: one made meanwhile still goes', () => {
    const q = enqueue([], ME, LUCAS, entry('Lait', { done: true }), 1);
    const sent = q[0];
    const newer = enqueue(q, ME, LUCAS, entry('Lait', { done: false }), 2);
    expect(settle(newer, sent, { is: 'sent' }, 5)).toEqual(newer);
    expect(settle(q, sent, { is: 'sent' }, 5)).toEqual([]);
  });

  it('waits longer after each failure, and the network coming back ends the wait', () => {
    let q = enqueue([], ME, LUCAS, entry('Lait'), 1);
    q = settle(q, q[0], { is: 'again', offline: true }, 100);
    expect([q[0].tries, wakeAt(q, ME)]).toEqual([1, 5100]);
    expect(nextUp(q, ME, 200)).toBeUndefined();
    q = settle(q, q[0], { is: 'again', offline: true }, 200);
    expect(wakeAt(q, ME)).toBe(15200);
    expect(nextUp(wake(q), ME, 200)?.entry.id).toBe('Lait');
  });

  it('an answer that says it was refused keeps it, with the reason, never to go again', () => {
    let q = enqueue([], ME, LUCAS, entry('Lait'), 1);
    q = settle(q, q[0], verdict({ status: 403, code: '42501', message: 'row-level security' }), 2);
    expect([q[0].state, q[0].why, nextUp(q, ME, 99), wakeAt(q, ME)]).toEqual(['refused', 'access', undefined, null]);
    expect(unsent(q, ME)).toHaveLength(1);
  });

  it('reads the server’s answers as the chat does: a duplicate means it arrived, nobody answering means later', () => {
    expect(verdict({ status: 201, code: '23505' })).toEqual({ is: 'sent' });
    expect(verdict({ status: 0 })).toEqual({ is: 'again', offline: true });
    expect(verdict({ status: 503 })).toEqual({ is: 'again', offline: false });
    expect(verdict({ status: 0, message: 'other_account' })).toEqual({ is: 'again', offline: false });
  });

  it('an owner who stopped sharing: what waited for them is refused, others still go', () => {
    let q = enqueue([], ME, LUCAS, entry('Lait'), 1);
    q = enqueue(q, ME, 'u-ana', entry('Thé'), 2);
    q = refuseFor(q, new Set(['u-ana']), ME);
    expect(q.map((w) => [w.owner, w.state, w.why])).toEqual([[LUCAS, 'refused', 'access'], ['u-ana', 'waiting', undefined]]);
  });

  it('shows my waiting changes on top of what the server said, new rows included', () => {
    let q = enqueue([], ME, LUCAS, entry('Lait', { done: true }), 1);
    q = enqueue(q, ME, LUCAS, entry('beurre'), 2);
    q = enqueue(q, 'u-other', LUCAS, entry('Pain', { done: true }), 3);
    const shown = withWaiting([entry('Lait'), entry('Pain')], q, ME, LUCAS);
    expect(shown.map((e) => [e.id, e.done])).toEqual([['Lait', true], ['Pain', false], ['beurre', false]]);
  });

  it('another account’s changes never go, nor count, under mine', () => {
    const q = enqueue([], 'u-other', LUCAS, entry('Lait'), 1);
    expect([nextUp(q, ME, 9), wakeAt(q, ME), unsent(q, ME)]).toEqual([undefined, null, []]);
  });

  it('keeps what was saved, without anything broken', () => {
    const good: Waiting = { key: keyOf(LUCAS, 'Lait'), me: ME, owner: LUCAS, entry: entry('Lait'), at: 1, tries: 2, nextAt: 3, state: 'refused', why: 'access' };
    expect(cleanQueue([good, { key: 'x' }, null, { ...good, entry: { id: 'y' } }])).toEqual([good]);
    expect(cleanQueue('nope')).toEqual([]);
  });
});
