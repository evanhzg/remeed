import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Outgoing } from './outbox';

// The runner against a pretend server that keeps one row per id, as the database does.
const s = vi.hoisted(() => ({
  user: 'a' as string | undefined,
  posted: [] as { id: string; me: string; body: string }[],
  /** What each next call does; none left: it works. */
  next: [] as ((m: { id: string }) => object | undefined)[],
}));
const store = vi.hoisted(() => new Map<string, string>());

vi.mock('@react-native-async-storage/async-storage', () => ({
  default: { getItem: async (k: string) => store.get(k) ?? null, setItem: async (k: string, v: string) => void store.set(k, v), removeItem: async (k: string) => void store.delete(k) },
}));
vi.mock('./supabase', () => ({ supabase: { auth: { getSession: async () => ({ data: { session: s.user ? { user: { id: s.user } } : null } }) } } }));
vi.mock('./circleApi', () => ({
  post: async (m: Outgoing) => {
    const special = s.next.shift()?.(m);
    if (special) return special;
    if (s.posted.some((p) => p.id === m.id)) return { status: 409, code: '23505' };
    s.posted.push({ id: m.id, me: m.me, body: m.body });
    return { status: 201, code: '23505' };
  },
}));

const { flushOutbox, fromOtherTab, resend, sendLater, unsentMessages, useOutbox } = await import('./outboxStore');
const write = (body: string, me = 'a', thread = 'item:1') => sendLater({ me, owner: 'o', thread, body, remindAt: null, photo: null });
const settled = async () => {
  for (let i = 0; i < 20; i++) await new Promise((r) => setTimeout(r, 0));
};
const due = () => useOutbox.setState((x) => ({ list: x.list.map((m) => ({ ...m, nextAt: 0 })) }));

beforeEach(() => {
  s.user = 'a';
  s.posted = [];
  s.next = [];
  useOutbox.setState({ list: [] });
});

describe('the outbox', () => {
  it('sends in order, and keeps them until the network is back', async () => {
    s.next = [() => ({ status: 0, message: 'Failed to fetch' })];
    await write('1');
    await settled();
    await write('2');
    await settled();
    expect(s.posted).toEqual([]);
    expect(unsentMessages('a')).toBe(2);
    expect(JSON.parse(store.get('remeed-outbox')!).state.list).toHaveLength(2);
    due();
    await flushOutbox();
    expect(s.posted.map((p) => p.body)).toEqual(['1', '2']);
    expect(unsentMessages('a')).toBe(0);
  });

  it('an answer that got lost: sent again, there once', async () => {
    s.next = [(m) => (s.posted.push({ id: m.id, me: 'a', body: 'x' }), { status: 0, message: 'lost' })];
    await write('x');
    await settled();
    due();
    await flushOutbox();
    expect(s.posted).toHaveLength(1);
    expect(unsentMessages('a')).toBe(0);
  });

  it('never sends what another account wrote on this device; it leaves when they are back', async () => {
    s.user = undefined;
    await write('of a');
    s.user = 'b';
    await flushOutbox();
    await write('of b', 'b');
    await settled();
    expect(s.posted).toMatchObject([{ me: 'b' }]);
    expect(unsentMessages('b')).toBe(0);
    s.user = 'a';
    await flushOutbox();
    expect(s.posted.map((p) => p.me)).toEqual(['b', 'a']);
  });

  it('the account changed while one was under way: a refusal about the other person is not its own', async () => {
    s.next = [() => ((s.user = 'b'), { status: 403, code: '42501' })];
    await write('x');
    await settled();
    expect(useOutbox.getState().list).toMatchObject([{ state: 'waiting', me: 'a' }]);
  });

  it('refused for good: says so, lets the next go, and goes when asked again', async () => {
    s.next = [() => ({ status: 403, code: '42501' })];
    await write('no');
    await settled();
    await write('yes');
    await settled();
    expect(s.posted.map((p) => p.body)).toEqual(['yes']);
    const refused = useOutbox.getState().list.find((m) => m.state === 'refused')!;
    expect(refused).toMatchObject({ body: 'no', why: 'access' });
    resend(refused.id);
    await settled();
    expect(s.posted.map((p) => p.body)).toEqual(['yes', 'no']);
  });

  it('two tabs: what the other one wrote is kept, what it sent is not sent again', async () => {
    s.next = [() => ({ status: 0 })];
    await write('here');
    await settled();
    const saved = JSON.parse(store.get('remeed-outbox')!);
    const [mine] = saved.state.list;
    fromOtherTab(JSON.stringify({ ...saved, state: { list: [mine, { ...mine, id: 'there', body: 'there' }] } }));
    expect(unsentMessages('a')).toBe(2);
    fromOtherTab('not json');
    expect(unsentMessages('a')).toBe(2);
    fromOtherTab(JSON.stringify({ ...saved, state: { list: [] } }));
    await flushOutbox();
    expect(s.posted).toEqual([]);
  });
});
