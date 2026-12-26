import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { List, ListItem } from './lists';

vi.mock('@react-native-async-storage/async-storage', () => ({ default: { getItem: async () => null, setItem: async () => undefined, removeItem: async () => undefined } }));
const api = vi.hoisted(() => ({
  people: [] as { owner_id: string; name: string; role: 'editor' | 'viewer'; scopes: string[] }[],
  recs: {} as Record<string, { store: string; id: string; data: unknown }[]>,
  down: false,
  refuse: false,
  /** How many answers get lost on the way back (the write itself landed). */
  lose: 0,
  /** Reads answer, writes don't. */
  putDown: false,
  /** Who the server sees as signed in. */
  session: 'u-manon' as string | undefined,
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
  GONE: 'gone',
  sessionUser: async () => api.session,
  onSignedIn: () => undefined,
  // Like the database: written by its id, a row lands once however often it is sent; an update
  // changes only a row still there.
  putRecord: async (_me: string, owner: string, store: string, id: string, data: Record<string, unknown>, mode?: 'new' | 'update') => {
    if (api.down || api.putDown) return { status: 0, message: 'Failed to fetch' };
    if (api.refuse || !api.people.some((p) => p.owner_id === owner && p.role === 'editor')) return { status: 403, code: '42501', message: 'new row violates row-level security policy' };
    if (mode === 'update' && !(api.recs[owner] ?? []).some((r) => r.id === id)) return { status: 200, code: 'gone' };
    api.written.push({ owner, id, data });
    api.recs[owner] = [...(api.recs[owner] ?? []).filter((r) => r.id !== id), { store, id, data }];
    if (api.lose > 0) {
      api.lose--;
      return { status: 0, message: 'Failed to fetch' };
    }
    return { status: 201, code: '23505' };
  },
}));
const { dropUnsent, flushShared, forgetShared, forgetSharedCopy, fromOtherTab, listChange, loadShared, startSharedLists, openable, ownersFor, queueFor, unsentShared, quickGroceries, sharedActions, sharedHistory, useSharedLists } = await import('./sharedLists');
const { useLists } = await import('./listsStore');

const ME = 'u-manon';
const LUCAS = 'u-lucas';
const list = (id: string, more: Partial<List> = {}): List => ({ id, name: 'Courses', kind: 'groceries', createdAt: 1, updatedAt: 2, ...more });
const entry = (id: string, more: Partial<ListItem> = {}): ListItem => ({ id, listId: 'l', text: id, done: false, createdAt: 1, updatedAt: 1, ...more });
const rec = (store: string, data: { id: string }) => ({ store, id: data.id, data });
const theirs = () => useSharedLists.getState().owners.find((o) => o.id === LUCAS)?.entries ?? [];
const flush = async () => {
  for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0));
};

beforeEach(() => {
  forgetShared();
  useLists.setState({ lists: [], entries: [] });
  api.people = [{ owner_id: LUCAS, name: 'Lucas', role: 'editor', scopes: ['lists'] }, { owner_id: 'u-ana', name: 'Ana', role: 'editor', scopes: ['stock'] }];
  api.recs = { [LUCAS]: [rec('list', list('l')), rec('list', list('w', { kind: 'workout' })), rec('listItem', entry('Lait')), rec('listItem', entry('Pain', { done: true, doneAt: 5, doneBy: LUCAS }))] };
  api.down = false;
  api.refuse = false;
  api.lose = 0;
  api.putDown = false;
  api.session = ME;
  api.gate = null;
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
    await flush();
    expect(api.written.at(-1)).toMatchObject({ owner: LUCAS, id: 'Lait', data: { done: true, doneBy: ME } });
    expect(theirs().find((e) => e.id === 'Lait')?.done).toBe(true);
    act.putBack('Lait');
    await flush();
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

  it('edits only the text and the amount', async () => {
    sharedActions(ME, LUCAS, 'l').edit('Lait', { text: 'Lait entier', qty: 2, note: 'bio' } as never);
    await flush();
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

  it('reads the owner’s copy again when a change is refused, and keeps it as "Not sent" until deleted', async () => {
    api.refuse = true;
    sharedActions(ME, LUCAS, 'l').tick('Lait');
    expect(theirs().find((e) => e.id === 'Lait')?.done).toBe(true);
    await flush();
    expect(theirs().find((e) => e.id === 'Lait')?.done).toBe(false);
    const q = useSharedLists.getState().queue;
    expect(q.map((w) => [w.entry.id, w.state, w.why])).toEqual([['Lait', 'refused', 'access']]);
    expect(unsentShared(ME)).toBe(1);
    dropUnsent(ME, [q[0].key]);
    expect(unsentShared(ME)).toBe(0);
  });
});

describe('a load on its way', () => {
  beforeEach(() => loadShared(ME));

  it('read before a tick, never takes the tick back, even once the tick has gone', async () => {
    let release = () => undefined as void;
    api.gate = new Promise<void>((r) => (release = r));
    const loading = loadShared(ME);
    await flush();
    api.gate = null;
    sharedActions(ME, LUCAS, 'l').tick('Lait');
    await flush();
    expect(unsentShared(ME)).toBe(0);
    release();
    await loading;
    expect(theirs().find((e) => e.id === 'Lait')?.done).toBe(true);
  });
});

describe('reading the queue', () => {
  it('gives the same array until the queue changes (a screen reading it never loops)', async () => {
    await loadShared(ME);
    api.down = true;
    sharedActions(ME, LUCAS, 'l').tick('Lait');
    await flush();
    const s = useSharedLists.getState();
    expect(queueFor(s, ME)).toHaveLength(1);
    expect(queueFor(s, ME)).toBe(queueFor(useSharedLists.getState(), ME));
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

describe('offline on a shared list (V17–V19)', () => {
  beforeEach(() => loadShared(ME));

  it('a change made offline never brings back an entry its owner removed meanwhile', async () => {
    api.down = true;
    sharedActions(ME, LUCAS, 'l').tick('Lait');
    await flush();
    // Lucas clears it at home.
    api.recs[LUCAS] = api.recs[LUCAS].filter((r) => r.id !== 'Lait');
    api.down = false;
    await loadShared(ME);
    await flush();
    expect(api.recs[LUCAS].some((r) => r.id === 'Lait')).toBe(false);
    expect(unsentShared(ME)).toBe(0);
    expect(theirs().some((e) => e.id === 'Lait')).toBe(false);
  });

  it('an entry added offline is new until it is sent, even changed again', async () => {
    api.down = true;
    const act = sharedActions(ME, LUCAS, 'l');
    act.addTyped('beurre');
    const id = theirs().find((e) => e.text === 'beurre')!.id;
    act.tick(id);
    await flush();
    expect(useSharedLists.getState().queue.map((w) => [w.entry.id, w.isNew, w.entry.done])).toEqual([[id, true, true]]);
    api.down = false;
    await loadShared(ME);
    await flush();
    expect(api.recs[LUCAS].find((r) => r.id === id)?.data).toMatchObject({ done: true });
  });

  it('back online with no lists screen open, what waits goes at once; another tab’s saved queue wins', async () => {
    const win = new EventTarget();
    const doc = Object.assign(new EventTarget(), { visibilityState: 'visible' });
    startSharedLists({ win, doc });
    await flush();
    api.down = true;
    sharedActions(ME, LUCAS, 'l').tick('Lait');
    await flush();
    api.down = false;
    // Waiting 5 s after the failure: only the event sends it now.
    expect(api.written).toEqual([]);
    win.dispatchEvent(new Event('online'));
    await flush();
    expect(api.written.map((w) => w.id)).toEqual(['Lait']);
    api.down = true;
    sharedActions(ME, LUCAS, 'l').tick('Pain');
    await flush();
    win.dispatchEvent(Object.assign(new Event('storage'), { key: 'remeed-shared-lists', newValue: JSON.stringify({ state: { queue: [] } }) }));
    expect(useSharedLists.getState().queue).toEqual([]);
  });

  it('another tab’s saved queue replaces this one’s, and nothing broken is taken', () => {
    fromOtherTab(JSON.stringify({ state: { queue: [{ key: `${LUCAS}|Lait`, me: ME, owner: LUCAS, entry: entry('Lait', { done: true }), at: 1, tries: 0, nextAt: 0, state: 'waiting' }, { key: 'x' }] } }));
    expect(useSharedLists.getState().queue.map((w) => w.entry.id)).toEqual(['Lait']);
    fromOtherTab('not json');
    expect(useSharedLists.getState().queue).toHaveLength(1);
  });

  it('a sign-out I didn’t choose drops their lists but keeps my waiting changes, sent when I am back', async () => {
    api.down = true;
    sharedActions(ME, LUCAS, 'l').tick('Lait');
    await flush();
    forgetSharedCopy();
    expect([useSharedLists.getState().owners, unsentShared(ME)]).toEqual([[], 1]);
    api.down = false;
    await loadShared(ME);
    await flush();
    expect(api.written.map((w) => w.id)).toEqual(['Lait']);
  });

  it('a load read while signed out never marks my changes as refused', async () => {
    api.down = true;
    sharedActions(ME, LUCAS, 'l').tick('Lait');
    await flush();
    api.down = false;
    api.putDown = true;
    api.session = undefined;
    api.people = [];
    await loadShared(ME);
    expect(useSharedLists.getState().queue.map((w) => w.state)).toEqual(['waiting']);
  });

  it('ticks 3 and adds 1 offline at once; back online, the owner gets all 4 exactly once, even after a lost answer', async () => {
    api.recs[LUCAS].push(rec('listItem', entry('Œufs')), rec('listItem', entry('Riz')));
    await loadShared(ME);
    api.down = true;
    const act = sharedActions(ME, LUCAS, 'l');
    act.tick('Lait');
    act.tick('Œufs');
    act.tick('Riz');
    act.addTyped('beurre');
    await flush();
    // Shown at once, waiting on the phone, nothing on the server.
    expect(theirs().filter((e) => e.done).map((e) => e.id).sort()).toEqual(['Lait', 'Pain', 'Riz', 'Œufs']);
    expect(unsentShared(ME)).toBe(4);
    expect(api.written).toEqual([]);
    // A load that fails changes nothing; one that answers keeps my changes on top until they go.
    await loadShared(ME);
    expect(useSharedLists.getState().status).toBe('offline');
    api.down = false;
    api.lose = 1;
    await loadShared(ME);
    await flush();
    // The first answer was lost: that change goes again, onto the same row.
    await flushShared(ME, 'now');
    await flush();
    expect(unsentShared(ME)).toBe(0);
    const rows = api.recs[LUCAS].filter((r) => r.store === 'listItem');
    expect(rows.filter((r) => (r.data as ListItem).text === 'beurre')).toHaveLength(1);
    expect(new Set(rows.map((r) => r.id)).size).toBe(rows.length);
    expect(rows.filter((r) => (r.data as ListItem).done && (r.data as ListItem).doneBy === ME).map((r) => r.id).sort()).toEqual(['Lait', 'Riz', 'Œufs']);
    expect(new Set(api.written.map((w) => w.id)).size).toBe(4);
  });

  it('a load while a change waits never takes it back', async () => {
    api.down = true;
    sharedActions(ME, LUCAS, 'l').tick('Lait');
    await flush();
    api.down = false;
    api.putDown = true;
    await loadShared(ME);
    await flush();
    expect(api.recs[LUCAS].find((r) => r.id === 'Lait')?.data).toMatchObject({ done: false });
    expect(theirs().find((e) => e.id === 'Lait')?.done).toBe(true);
    expect(unsentShared(ME)).toBe(1);
  });

  it('a newer change to the same entry replaces the one waiting', async () => {
    api.down = true;
    const act = sharedActions(ME, LUCAS, 'l');
    act.tick('Lait');
    act.putBack('Lait');
    await flush();
    expect(unsentShared(ME)).toBe(1);
    expect(useSharedLists.getState().queue[0].entry.done).toBe(false);
  });

  it('Lucas stops sharing while I am offline: my changes come back "Not sent", and the copy goes (V18)', async () => {
    api.down = true;
    sharedActions(ME, LUCAS, 'l').tick('Lait');
    await flush();
    api.down = false;
    api.people = [];
    await loadShared(ME);
    await flush();
    expect(useSharedLists.getState().owners).toEqual([]);
    expect(useSharedLists.getState().queue.map((w) => [w.state, w.why])).toEqual([['refused', 'access']]);
    expect(api.written).toEqual([]);
  });

  it('signing out erases the queue with the copy; another account never sends mine (V19)', async () => {
    api.down = true;
    sharedActions(ME, LUCAS, 'l').tick('Lait');
    await flush();
    api.down = false;
    await flushShared('u-other', 'now');
    expect(api.written).toEqual([]);
    expect(unsentShared('u-other')).toBe(0);
    forgetShared();
    expect([unsentShared(ME), useSharedLists.getState().queue]).toEqual([0, []]);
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
