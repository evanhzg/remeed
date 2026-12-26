import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { List, ListItem } from './lists';

vi.mock('@react-native-async-storage/async-storage', () => ({ default: { getItem: async () => null, setItem: async () => undefined, removeItem: async () => undefined } }));
const api = vi.hoisted(() => ({
  people: [] as { owner_id: string; name: string; role: 'editor' | 'viewer'; scopes: string[] }[],
  recs: {} as Record<string, { store: string; id: string; data: unknown }[]>,
  down: false,
  refuse: false,
  /** Holds the next owner read until released. */
  gate: null as Promise<void> | null,
  written: [] as { owner: string; id: string; data: Record<string, unknown> }[],
}));
vi.mock('./circleApi', () => ({
  circlesIBelong: async () => {
    if (api.down) throw new Error('offline');
    return api.people;
  },
  ownerRecords: async (owner: string) => {
    if (api.down) throw new Error('offline');
    const answer = structuredClone(api.recs[owner] ?? []);
    if (api.gate) await api.gate;
    return answer;
  },
  writeRecord: async (owner: string, _store: string, id: string, data: Record<string, unknown>) => {
    if (api.down) throw new TypeError('Failed to fetch');
    if (api.refuse) throw { code: '42501', message: 'new row violates row-level security policy' };
    api.written.push({ owner, id, data });
  },
}));
const { forgetShared, listChange, loadShared, openable, ownersFor, quickGroceries, sharedActions, sharedHistory, useSharedLists } = await import('./sharedLists');
const { useLists } = await import('./listsStore');
const { useToast } = await import('./toast');
const { tlx } = await import('./listsText');

const ME = 'u-manon';
const LUCAS = 'u-lucas';
const list = (id: string, more: Partial<List> = {}): List => ({ id, name: 'Courses', kind: 'groceries', createdAt: 1, updatedAt: 2, ...more });
const entry = (id: string, more: Partial<ListItem> = {}): ListItem => ({ id, listId: 'l', text: id, done: false, createdAt: 1, updatedAt: 1, ...more });
const rec = (store: string, data: { id: string }) => ({ store, id: data.id, data });
const theirs = () => useSharedLists.getState().owners.find((o) => o.id === LUCAS)?.entries ?? [];
const flush = () => new Promise((r) => setTimeout(r, 0));

beforeEach(() => {
  forgetShared();
  useLists.setState({ lists: [], entries: [] });
  api.people = [{ owner_id: LUCAS, name: 'Lucas', role: 'editor', scopes: ['lists'] }, { owner_id: 'u-ana', name: 'Ana', role: 'editor', scopes: ['stock'] }];
  api.recs = { [LUCAS]: [rec('list', list('l')), rec('list', list('w', { kind: 'workout' })), rec('listItem', entry('Lait')), rec('listItem', entry('Pain', { done: true, doneAt: 5, doneBy: LUCAS }))] };
  api.down = false;
  api.refuse = false;
  api.gate = null;
  useToast.getState().hide();
  api.written = [];
});

describe('lists shared with me', () => {
  it('keeps the owners who share lists, apart from my own lists (V14, V21)', async () => {
    await loadShared(ME);
    const s = useSharedLists.getState();
    expect([s.account, s.status, s.owners.map((o) => o.id)]).toEqual([ME, 'ok', [LUCAS]]);
    // A workout opens on its owner's page, not in my Lists tab.
    expect(openable(s.owners[0]).map((l) => l.id)).toEqual(['l']);
    expect([useLists.getState().lists, useLists.getState().entries]).toEqual([[], []]);
  });

  it('keeps the last copy offline, and drops it once they stop sharing (V18)', async () => {
    await loadShared(ME);
    api.down = true;
    await loadShared(ME);
    expect([useSharedLists.getState().status, theirs().length]).toEqual(['offline', 2]);
    api.down = false;
    api.people = [];
    await loadShared(ME);
    expect(useSharedLists.getState().owners).toEqual([]);
  });

  it('never shows one account the copy of another, and forgets it at sign-out (V19)', async () => {
    await loadShared(ME);
    api.down = true;
    await loadShared('u-other');
    expect(useSharedLists.getState()).toMatchObject({ account: 'u-other', owners: [] });
    api.down = false;
    await loadShared(ME);
    forgetShared();
    expect(useSharedLists.getState()).toMatchObject({ account: null, owners: [], at: null });
  });

  it('gives the same empty answer each time before anything is loaded (a screen reading it never loops)', () => {
    expect(ownersFor(useSharedLists.getState(), ME)).toBe(ownersFor(useSharedLists.getState(), ME));
  });

  it('suggests what the list has had, latest first', () => {
    expect(sharedHistory([entry('a', { updatedAt: 1 }), entry('b', { updatedAt: 3 }), entry('A', { updatedAt: 2 }), entry('x', { listId: 'other' })], 'l')).toEqual(['b', 'A']);
  });
});

describe('an editor on a shared list', () => {
  beforeEach(() => loadShared(ME));

  it('ticks and puts back, as themselves, into the owner’s records', async () => {
    const act = sharedActions(ME, LUCAS, 'l');
    act.tick('Lait');
    expect(api.written.at(-1)).toMatchObject({ owner: LUCAS, id: 'Lait', data: { done: true, doneBy: ME } });
    expect(theirs().find((e) => e.id === 'Lait')?.done).toBe(true);
    act.putBack('Lait');
    expect(api.written.at(-1)?.data).toMatchObject({ done: false });
    expect(api.written.at(-1)?.data.doneBy).toBeUndefined();
  });

  it('adds as themselves, adds to a row already there, and offers no undo for a new row', () => {
    const act = sharedActions(ME, LUCAS, 'l');
    const r = act.addTyped('beurre, 2 lait');
    expect(r.added).toBe(1);
    expect(r.undo).toBeUndefined();
    expect(theirs().find((e) => e.text === 'beurre')).toMatchObject({ addedBy: ME, listId: 'l' });
    expect(theirs().find((e) => e.id === 'Lait')?.qty).toBe(3);
    const grown = act.addTyped('lait');
    grown.undo!();
    expect(theirs().find((e) => e.id === 'Lait')?.qty).toBe(3);
  });

  it('edits only the text and the amount', () => {
    sharedActions(ME, LUCAS, 'l').edit('Lait', { text: 'Lait entier', qty: 2, note: 'bio' } as never);
    expect(api.written.at(-1)?.data).toMatchObject({ text: 'Lait entier', qty: 2 });
    expect(api.written.at(-1)?.data.note).toBeUndefined();
  });

  it('puts all back with one undo', () => {
    const act = sharedActions(ME, LUCAS, 'l');
    const { count, undo } = act.putAllBack();
    expect([count, theirs().find((e) => e.id === 'Pain')?.done]).toEqual([1, false]);
    undo();
    expect(theirs().find((e) => e.id === 'Pain')).toMatchObject({ done: true, doneBy: LUCAS });
  });

  it('reads the owner’s copy again when a change is refused, and says so', async () => {
    api.refuse = true;
    sharedActions(ME, LUCAS, 'l').tick('Lait');
    expect(theirs().find((e) => e.id === 'Lait')?.done).toBe(true);
    await flush();
    await flush();
    expect(theirs().find((e) => e.id === 'Lait')?.done).toBe(false);
    expect(useToast.getState().toast?.text).toBe(tlx.notSentAccess);
  });

  it('offline, a change that never left is undone on screen and in the saved copy, and I am told', async () => {
    api.down = true;
    const act = sharedActions(ME, LUCAS, 'l');
    act.tick('Lait');
    expect(theirs().find((e) => e.id === 'Lait')?.done).toBe(true);
    const { sent } = act.addTyped('beurre');
    expect(theirs().some((e) => e.text === 'beurre')).toBe(true);
    expect(await sent).toBe(false);
    await flush();
    expect(theirs().find((e) => e.id === 'Lait')?.done).toBe(false);
    expect(theirs().some((e) => e.text === 'beurre')).toBe(false);
    expect(useSharedLists.getState().status).toBe('offline');
    // What is saved on the phone is the server's copy, not what failed.
    const saved = (useSharedLists.persist.getOptions().partialize!(useSharedLists.getState()) as { owners: { entries: ListItem[] }[] }).owners[0].entries;
    expect(saved.find((e) => e.id === 'Lait')?.done).toBe(false);
    expect(useToast.getState().toast?.text).toBe(tlx.notSentOffline);
    expect(api.written).toEqual([]);
  });

  it('a load already on its way, read before a tick, never takes the tick back', async () => {
    let release = () => undefined as void;
    api.gate = new Promise<void>((r) => (release = r));
    const loading = loadShared(ME);
    await flush();
    api.gate = null;
    sharedActions(ME, LUCAS, 'l').tick('Lait');
    await flush();
    release();
    await loading;
    expect(theirs().find((e) => e.id === 'Lait')?.done).toBe(true);
  });
});

describe('Realtime', () => {
  it('reads the lists again only for a list or an entry, or a change that doesn’t say', () => {
    expect(listChange({ new: { store: 'listItem' } })).toBe(true);
    expect(listChange({ old: { store: 'list' } })).toBe(true);
    expect(listChange({})).toBe(true);
    expect(listChange({ new: { store: 'glucose' } })).toBe(false);
    expect(listChange({ new: { store: 'meal' }, old: { store: 'meal' } })).toBe(false);
  });
});

describe('quick add', () => {
  const owner = (role: 'editor' | 'viewer', lists: List[]) => ({ id: LUCAS, name: 'Lucas', role, lists, entries: [] });
  it('opens my own groceries list when I use one (V20)', () => {
    expect(quickGroceries([list('mine', { updatedAt: 5 })], [], [owner('editor', [list('l')])])).toBeUndefined();
    expect(quickGroceries([list('mine', { updatedAt: 1 })], [entry('x', { listId: 'mine' })], [owner('editor', [list('l')])])).toBeUndefined();
  });
  it('opens the one shared with me when mine is unused, never a viewer’s or one of two', () => {
    const fresh = [list('seed-1', { updatedAt: 1 })];
    expect(quickGroceries(fresh, [], [owner('editor', [list('l')])])).toEqual({ owner: LUCAS, id: 'l' });
    expect(quickGroceries(fresh, [], [owner('viewer', [list('l')])])).toBeUndefined();
    expect(quickGroceries(fresh, [], [owner('editor', [list('l'), list('m')])])).toBeUndefined();
  });
});
