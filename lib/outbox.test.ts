import { describe, expect, it } from 'vitest';
import { cleanOutbox, drop, inThread, nextUp, type Outgoing, pending, retry, settle, verdict, waitAfter, wake, wakeAt } from './outbox';

const msg = (id: string, p: Partial<Outgoing> = {}): Outgoing => ({ id, me: 'a', owner: 'o', thread: 'item:1', body: id, remindAt: null, at: 0, tries: 0, nextAt: 0, state: 'waiting', ...p });

describe('what an answer means', () => {
  it('a duplicate had arrived: it is sent, not posted again', () => {
    expect(verdict({ status: 409, code: '23505' })).toEqual({ is: 'sent' });
  });
  it('no answer, a session to renew or a server in trouble: again later', () => {
    expect(verdict({ status: 0, message: 'TypeError: Failed to fetch' })).toEqual({ is: 'again', offline: true });
    for (const status of [401, 408, 429, 500, 503]) expect(verdict({ status })).toEqual({ is: 'again', offline: false });
    expect(verdict({ status: 403, code: '42501', message: 'other_account' })).toEqual({ is: 'again', offline: false });
  });
  it('a real refusal says why', () => {
    expect(verdict({ status: 403, code: '42501' })).toEqual({ is: 'refused', why: 'access' });
    expect(verdict({ status: 400, code: 'P0001', message: 'consent_required' })).toEqual({ is: 'refused', why: 'consent' });
    expect(verdict({ status: 400, code: '23514' })).toEqual({ is: 'refused', why: 'long' });
    expect(verdict({ status: 400, code: 'P0001', message: 'photo_limit' })).toEqual({ is: 'refused', why: 'photos' });
  });
});

describe('the order', () => {
  it('a message never overtakes an earlier one of its thread; another thread goes on', () => {
    const list = [msg('1', { nextAt: 50 }), msg('2'), msg('3', { thread: 'list:1' })];
    expect(nextUp(list, 'a', 10)?.id).toBe('3');
    expect(nextUp(list.slice(0, 2), 'a', 10)).toBeNull();
    expect(nextUp(list, 'a', 50)?.id).toBe('1');
    expect(wakeAt(list.slice(0, 2), 'a')).toBe(50);
  });
  it('a refused one lets the next go, and keeps its place when tried again', () => {
    const list = settle([msg('1'), msg('2')], '1', { is: 'refused', why: 'access' }, 0);
    expect(nextUp(list, 'a', 0)?.id).toBe('2');
    expect(nextUp(retry(list, '1'), 'a', 0)?.id).toBe('1');
  });
  it('waits longer each time, until the network is back', () => {
    const once = settle([msg('1')], '1', { is: 'again', offline: true }, 1000);
    expect(once[0]).toMatchObject({ tries: 1, nextAt: 1000 + waitAfter(1) });
    expect(waitAfter(3)).toBeGreaterThan(waitAfter(2));
    expect(waitAfter(99)).toBe(waitAfter(8));
    expect(nextUp(wake(once), 'a', 1000)?.id).toBe('1');
  });
});

describe('another account on the device', () => {
  it('neither sends, counts nor shows what someone else wrote', () => {
    const list = [msg('1')];
    expect(nextUp(list, 'b', 0)).toBeNull();
    expect(wakeAt(list, 'b')).toBeNull();
    expect(pending(list, 'b')).toEqual([]);
    expect(inThread(list, 'b', 'o', 'item:1', new Set())).toEqual([]);
  });
});

describe('what is kept', () => {
  it('hides what the server gave back, and drops what was deleted', () => {
    expect(inThread([msg('1'), msg('2')], 'a', 'o', 'item:1', new Set(['1'])).map((m) => m.id)).toEqual(['2']);
    expect(drop([msg('1'), msg('2')], ['1']).map((m) => m.id)).toEqual(['2']);
  });
  it('reads back only sound, unsent messages', () => {
    expect(cleanOutbox([msg('1'), msg('2', { state: 'sent' }), null, { id: 3 }]).map((m) => m.id)).toEqual(['1']);
    expect(cleanOutbox('broken')).toEqual([]);
  });
});
