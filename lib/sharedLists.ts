// Lists others share with me, in my own Lists tab. Read online from each owner's records (the
// database decides what comes back), and the last copy kept on this device so it opens in a shop
// with no network. That copy is theirs: a separate store, never synced, never in my backup
// file, erased at sign-out and when another account signs in. My own stores never hold it.
// What I change on them waits here too until the network answers (lib/sharedQueue.ts).

import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { SHARED_LISTS_KEY } from './backup-format';
import type { Role } from './circle';
import { circlesIBelong, GONE, onSignedIn, ownerRecords, putRecord, type RecordChange, sessionUser } from './circleApi';
import { applyTyped, type List, type ListItem, makeEntry, PUT_BACK, remember, type Swap, takenPatch, ticked } from './lists';
import { isStale } from './chores';
import { cleanQueue, enqueue, nextUp, refuseFor, settle, unsent, verdict, type Waiting, wake, wakeAt, withWaiting } from './sharedQueue';

export type SharedOwner = { id: string; name: string; role: Role; lists: List[]; entries: ListItem[] };

/** 'offline': the last load failed, what shows is the copy of `at`. */
export type SharedStatus = 'loading' | 'ok' | 'offline';

type State = {
  account: string | null;
  owners: SharedOwner[];
  /** When the copy was last read from the server. */
  at: number | null;
  status: SharedStatus;
  /** My changes the owners' records don't have yet, and those refused. */
  queue: Waiting[];
};

const empty = (account: string | null): Pick<State, 'account' | 'owners' | 'at'> => ({ account, owners: [], at: null });

export const useSharedLists = create<State>()(
  persist(() => ({ ...empty(null), status: 'loading' as SharedStatus, queue: [] as Waiting[] }), {
    name: SHARED_LISTS_KEY,
    version: 1,
    storage: createJSONStorage(() => AsyncStorage),
    partialize: ({ account, owners, at, queue }) => ({ account, owners, at, queue }),
    // A change made before the storage was read stays, after it.
    merge: (saved, cur) => {
      const old = (saved ?? {}) as Partial<State>;
      const queue = cleanQueue(old.queue);
      return { ...cur, ...old, status: cur.status, queue: [...queue.filter((w) => !cur.queue.some((c) => c.key === w.key)), ...cur.queue] };
    },
    onRehydrateStorage: () => () => {
      const me = useSharedLists.getState().account;
      if (me) void flushShared(me);
    },
  }),
);

const NO_QUEUE: Waiting[] = [];
let last: { queue: Waiting[]; me: string | undefined; mine: Waiting[] } = { queue: NO_QUEUE, me: undefined, mine: NO_QUEUE };
/** What waits or was refused for this account: the same array until the queue changes, so a screen reading it doesn't loop. */
export const queueFor = (s: Pick<State, 'queue'>, me: string | undefined): Waiting[] => {
  if (!me || !s.queue.length) return NO_QUEUE;
  if (last.queue !== s.queue || last.me !== me) {
    const mine = unsent(s.queue, me);
    last = { queue: s.queue, me, mine: mine.length ? mine : NO_QUEUE };
  }
  return last.mine;
};
/** Changes not on the server yet: a reason to warn before signing out. */
export const unsentShared = (me: string): number => unsent(useSharedLists.getState().queue, me).length;

const NONE: SharedOwner[] = [];

/** What this account may read of the copy: nothing of another account's. The same empty array each time, so a screen reading it doesn't loop. */
export function ownersFor(s: Pick<State, 'account' | 'owners'>, me: string | undefined): SharedOwner[] {
  return me && s.account === me ? s.owners : NONE;
}

/** The lists that open in my Lists tab: a workout is read on its owner's page, done by its owner. */
export const openable = (o: SharedOwner): List[] => o.lists.filter((l) => l.kind !== 'workout');

/** One shared list and whose it is. */
export function findShared(owners: SharedOwner[], owner: string, listId: string): { owner: SharedOwner; list: List } | undefined {
  const o = owners.find((x) => x.id === owner);
  const list = o?.lists.find((l) => l.id === listId && l.kind !== 'workout');
  return o && list ? { owner: o, list } : undefined;
}

/** What a list has had, latest first, once per spelling: its suggestions on a phone that never had its history. */
export function sharedHistory(entries: ListItem[], listId: string): string[] {
  return entries
    .filter((e) => e.listId === listId && !e.session && e.text)
    .sort((a, b) => a.updatedAt - b.updatedAt)
    .reduce<string[]>((h, e) => remember(h, e.text), []);
}

/**
 * Quick add (+ → Groceries) opens my own groceries list, unless none of mine is in use and exactly
 * one is shared with me that I can add to: then that one.
 */
export function quickGroceries(lists: List[], entries: ListItem[], owners: SharedOwner[]): { owner: string; id: string } | undefined {
  const inUse = lists.some((l) => l.kind === 'groceries' && (l.updatedAt !== l.createdAt || entries.some((e) => e.listId === l.id)));
  if (inUse) return undefined;
  const theirs = owners.filter((o) => o.role === 'editor').flatMap((o) => o.lists.filter((l) => l.kind === 'groceries').map((l) => ({ owner: o.id, id: l.id })));
  return theirs.length === 1 ? theirs[0] : undefined;
}

let run = 0;

/** Reads every list shared with me. Owners who stopped sharing drop out; offline, the copy stays. */
export async function loadShared(me: string): Promise<void> {
  const mine = ++run;
  if (useSharedLists.getState().account !== me) useSharedLists.setState({ ...empty(me), status: 'loading' });
  try {
    const people = (await circlesIBelong(me)).filter((p) => p.scopes.includes('lists'));
    const owners = await Promise.all(
      people.map(async (p): Promise<SharedOwner> => {
        const recs = await ownerRecords(p.owner_id, ['list', 'listItem']);
        const of = <T,>(store: string) => recs.filter((r) => r.store === store).map((r) => r.data as T);
        return { id: p.owner_id, name: p.name, role: p.role, lists: of<List>('list'), entries: of<ListItem>('listItem') };
      }),
    );
    // A newer load, or another account since: this answer is dropped.
    if (mine !== run || useSharedLists.getState().account !== me) return;
    // An owner who stopped sharing: what waited for them can't go, once it is sure the load ran as me
    // (an answer read signed out would look like nobody sharing). The rest shows on top of what the server said.
    const asMe = (await sessionUser().catch(() => undefined)) === me;
    if (mine !== run || useSharedLists.getState().account !== me) return;
    const queue = asMe ? refuseFor(useSharedLists.getState().queue, new Set(owners.map((o) => o.id)), me) : useSharedLists.getState().queue;
    useSharedLists.setState({ owners: owners.map((o) => ({ ...o, entries: withWaiting(o.entries, queue, me, o.id) })), at: Date.now(), status: 'ok', queue });
    void flushShared(me, 'now');
  } catch {
    if (mine === run && useSharedLists.getState().account === me) useSharedLists.setState({ status: 'offline' });
  }
}

/**
 * Signed out without choosing it (session revoked or expired): their lists leave this phone, but my
 * waiting changes stay, kept under my account; they go if I sign in again, and never under another.
 */
export function forgetSharedCopy() {
  run++;
  clearTimeout(timer);
  useSharedLists.setState({ ...empty(null), status: 'loading' });
}

/** Signing out (after the warning): their lists, and what waited to go to them, leave this phone. */
export function forgetShared() {
  run++;
  clearTimeout(timer);
  useSharedLists.setState({ ...empty(null), status: 'loading', queue: [] });
}

/** A Realtime change worth reading the lists again for: a list or an entry, or one that doesn't say. */
export function listChange(c: RecordChange): boolean {
  const store = c.new?.store ?? c.old?.store;
  return typeof store !== 'string' || store === 'list' || store === 'listItem';
}

/**
 * An editor changes one entry of `owner`'s list: shown at once, kept on the phone, and sent as soon
 * as the network answers (the server stamps the time). Offline, it waits; sent twice, it lands once.
 * A load already on its way, read before this change, is dropped.
 */
export function writeShared(me: string, owner: string, entry: ListItem): void {
  run++;
  const put = (s: State) => s.owners.map((o) => (o.id !== owner ? o : { ...o, entries: o.entries.some((e) => e.id === entry.id) ? o.entries.map((e) => (e.id === entry.id ? entry : e)) : [...o.entries, entry] }));
  const isNew = (s: State) => !s.owners.find((o) => o.id === owner)?.entries.some((e) => e.id === entry.id);
  useSharedLists.setState((s) => ({ owners: put(s), queue: enqueue(s.queue, me, owner, entry, Date.now(), isNew(s)) }));
  void flushShared(me);
}

/** "Delete" on changes that were not sent: they leave, and the list shows the server's copy again. */
export function dropUnsent(me: string, keys: readonly string[]) {
  useSharedLists.setState((s) => ({ queue: s.queue.filter((w) => !(w.me === me && keys.includes(w.key))) }));
  void loadShared(me);
}

let sending = false;
let again = false;
let timer: ReturnType<typeof setTimeout> | undefined;

/** Sends what may go now, oldest first, one at a time; then sets the next look. */
export async function flushShared(me: string, now?: 'now'): Promise<void> {
  if (!useSharedLists.persist.hasHydrated()) return;
  if (now) useSharedLists.setState((s) => ({ queue: wake(s.queue) }));
  if (sending) {
    again = true;
    return;
  }
  sending = true;
  clearTimeout(timer);
  let reload = false;
  // Several tabs of the app at once: one sends, from what is saved (another tab may have changed it).
  const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined;
  const send = async () => {
    if (locks) fromOtherTab(await AsyncStorage.getItem(SHARED_LISTS_KEY));
    for (;;) {
      const w = nextUp(useSharedLists.getState().queue, me, Date.now());
      if (!w) return;
      const answer = await putRecord(me, w.owner, 'listItem', w.entry.id, w.entry as unknown as Record<string, unknown>, w.isNew ? 'new' : 'update');
      const v = verdict(answer);
      useSharedLists.setState((s) => ({ queue: settle(s.queue, w, v, Date.now()) }));
      // Refused, or removed by its owner meanwhile: the list shows what the server has.
      if (v.is === 'refused' || answer.code === GONE) reload = true;
      // Nobody answered: the next one wouldn't fare better.
      if (v.is === 'again') return;
    }
  };
  try {
    if (locks) await locks.request(`remeed-shared-lists:${me}`, send);
    else await send();
  } catch (e) {
    console.warn('shared lists', e);
  } finally {
    sending = false;
  }
  if (again) {
    again = false;
    return flushShared(me);
  }
  if (reload) void loadShared(me);
  const at = wakeAt(useSharedLists.getState().queue, me);
  if (at !== null) timer = setTimeout(() => void flushShared(me), Math.max(at - Date.now(), 0));
}

const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

type Fields = Partial<Pick<ListItem, 'text' | 'qty' | 'unit'>>;

/**
 * What an editor does on `owner`'s list, from this phone: the same changes as on one's own list,
 * each written into their records. Reads the copy when called, so a second tap counts from the first.
 */
export function sharedActions(me: string, owner: string, listId: string, capitalize = false) {
  const entries = () => useSharedLists.getState().owners.find((o) => o.id === owner)?.entries ?? [];
  const list = () => useSharedLists.getState().owners.find((o) => o.id === owner)?.lists.find((l) => l.id === listId);
  const write = (e: ListItem) => void writeShared(me, owner, e);
  const change = (id: string, patch: (e: ListItem) => Partial<ListItem>) => {
    const e = entries().find((x) => x.id === id);
    if (e) write({ ...e, ...patch(e), updatedAt: Date.now() });
  };
  const make = (input: string, es: ListItem[], now: number, cat?: string) => {
    const l = list();
    return l ? makeEntry({ id: uid(), listId, kind: l.kind, input, now, entries: es, cats: l.cats, capitalize, extra: { ...(cat ? { cat } : {}), addedBy: me } }) : undefined;
  };
  return {
    tick: (id: string, swap?: Swap) => change(id, () => takenPatch(Date.now(), swap, me)),
    putBack: (id: string) => change(id, () => PUT_BACK),
    toggleHome: (id: string) => change(id, (e) => ({ home: !e.home })),
    clearSwap: (id: string) => change(id, () => ({ swap: undefined })),
    /** Its text and amount only. */
    edit: (id: string, p: Fields) => change(id, () => ({ ...('text' in p ? { text: p.text } : {}), ...('qty' in p ? { qty: p.qty } : {}), ...('unit' in p ? { unit: p.unit } : {}) })),
    /** `undo` only when nothing new was added: a member never deletes. */
    addTyped: (input: string, extra?: { cat?: string }) => {
      const now = Date.now();
      const r = applyTyped(entries(), listId, list()?.kind, input, extra?.cat, (part, es) => make(part, es, now, extra?.cat));
      for (const e of [...r.added, ...r.merged.map((m) => ({ ...m.after, updatedAt: now }))]) write(e);
      const undo = r.added.length ? undefined : () => r.merged.forEach((m) => write({ ...m.before, updatedAt: Date.now() }));
      return { added: r.added.length, merged: r.merged.map((m) => m.after), undo };
    },
    putAllBack: () => {
      const l = list();
      const was = ticked(entries(), listId).filter((e) => !l || !isStale(l, e, Date.now()));
      for (const e of was) write({ ...e, ...PUT_BACK, home: e.home, restockedAt: undefined, updatedAt: Date.now() });
      const undo = () => {
        for (const w of was) {
          const e = entries().find((x) => x.id === w.id);
          if (e && !e.done) write({ ...e, done: true, doneAt: w.doneAt, doneBy: w.doneBy, swap: w.swap, restockedAt: w.restockedAt, updatedAt: Date.now() });
        }
      };
      return { count: was.length, undo };
    },
    addMany: (texts: string[], cat?: string) => {
      let added = 0;
      for (const text of texts) {
        const e = make(text, entries(), Date.now(), cat);
        if (e) {
          write(e);
          added++;
        }
      }
      return { added };
    },
  };
}

/** Another tab of the app changed or sent something: what is saved is the truth, or this one would send or write over it. */
export function fromOtherTab(saved: string | null) {
  let queue: unknown;
  try {
    queue = saved && JSON.parse(saved).state?.queue;
  } catch {
    return;
  }
  if (queue === undefined) return;
  useSharedLists.setState({ queue: cleanQueue(queue) });
}

type Env = { win: Pick<EventTarget, 'addEventListener'>; doc: Pick<EventTarget, 'addEventListener'> & { visibilityState?: string } };

/** Sends what waits at app start, when the network or the app is back and at sign-in, whatever screen is open. */
export function startSharedLists(env: Env = { win: window, doc: document }) {
  const now = async () => {
    const me = await sessionUser().catch(() => undefined);
    if (me) void flushShared(me, 'now');
  };
  env.win.addEventListener('online', () => void now());
  env.win.addEventListener('storage', (e) => (e as StorageEvent).key === SHARED_LISTS_KEY && fromOtherTab((e as StorageEvent).newValue));
  env.doc.addEventListener('visibilitychange', () => env.doc.visibilityState !== 'hidden' && void now());
  onSignedIn(() => void now());
  useSharedLists.persist.onFinishHydration(() => void now());
  if (useSharedLists.persist.hasHydrated()) void now();
}
