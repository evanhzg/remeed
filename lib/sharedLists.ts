// Lists others share with me, in my own Lists tab. Read online from each owner's records (the
// database decides what comes back), and the last copy kept on this device so it opens in a shop
// with no network. That copy is theirs: a separate store, never synced, never in my backup
// file, erased at sign-out and when another account signs in. My own stores never hold it.

import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { SHARED_LISTS_KEY } from './backup-format';
import type { Role } from './circle';
import { circlesIBelong, ownerRecords, writeRecord } from './circleApi';
import { applyTyped, type List, type ListItem, makeEntry, PUT_BACK, remember, type Swap, takenPatch, ticked } from './lists';

export type SharedOwner = { id: string; name: string; role: Role; lists: List[]; entries: ListItem[] };

/** 'offline': the last load failed, what shows is the copy of `at`. */
export type SharedStatus = 'loading' | 'ok' | 'offline';

type State = {
  account: string | null;
  owners: SharedOwner[];
  /** When the copy was last read from the server. */
  at: number | null;
  status: SharedStatus;
};

const empty = (account: string | null): Pick<State, 'account' | 'owners' | 'at'> => ({ account, owners: [], at: null });

export const useSharedLists = create<State>()(
  persist(() => ({ ...empty(null), status: 'loading' as SharedStatus }), {
    name: SHARED_LISTS_KEY,
    version: 1,
    storage: createJSONStorage(() => AsyncStorage),
    partialize: ({ account, owners, at }) => ({ account, owners, at }),
  }),
);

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
    useSharedLists.setState({ owners, at: Date.now(), status: 'ok' });
  } catch {
    if (mine === run && useSharedLists.getState().account === me) useSharedLists.setState({ status: 'offline' });
  }
}

/** Signing out: their lists leave this phone. */
export function forgetShared() {
  run++;
  useSharedLists.setState({ ...empty(null), status: 'loading' });
}

/**
 * An editor writes one entry of `owner`'s list: shown at once, then sent (the server stamps the
 * time). Refused or unreachable, the server's copy is read again.
 */
export async function writeShared(me: string, owner: string, entry: ListItem): Promise<boolean> {
  const put = (s: State) => s.owners.map((o) => (o.id !== owner ? o : { ...o, entries: o.entries.some((e) => e.id === entry.id) ? o.entries.map((e) => (e.id === entry.id ? entry : e)) : [...o.entries, entry] }));
  useSharedLists.setState((s) => ({ owners: put(s) }));
  try {
    await writeRecord(owner, 'listItem', entry.id, entry as unknown as Record<string, unknown>);
    return true;
  } catch {
    await loadShared(me);
    return false;
  }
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
      const was = ticked(entries(), listId);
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
