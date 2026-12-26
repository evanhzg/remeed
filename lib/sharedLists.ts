// Lists others share with me, in my own Lists tab. Read online from each owner's records (the
// database decides what comes back), and the last copy kept on this device so it opens in a shop
// with no network. That copy is theirs: a separate store, never synced, never in my backup
// file, erased at sign-out and when another account signs in. My own stores never hold it.

import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { SHARED_LISTS_KEY } from './backup-format';
import type { Role } from './circle';
import { circlesIBelong, ownerRecords, type RecordChange, writeRecord } from './circleApi';
import { tlx } from './listsText';
import { useToast } from './toast';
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

/** A Realtime change worth reading the lists again for: a list or an entry, or one that doesn't say. */
export function listChange(c: RecordChange): boolean {
  const store = c.new?.store ?? c.old?.store;
  return typeof store !== 'string' || store === 'list' || store === 'listItem';
}

/**
 * An editor writes one entry of `owner`'s list: shown at once, then sent (the server stamps the
 * time). Refused or unreachable, the entry goes back to what it was, on screen and in the copy,
 * I am told it was not sent, and the server's copy is read again. A load already on its way, read
 * before this change, is dropped.
 */
export async function writeShared(me: string, owner: string, entry: ListItem, before: ListItem | undefined): Promise<boolean> {
  run++;
  const swap = (s: State, from: ListItem | undefined, to: ListItem | undefined) =>
    s.owners.map((o) => {
      if (o.id !== owner) return o;
      const rest = o.entries.filter((e) => e.id !== entry.id);
      const was = o.entries.find((e) => e.id === entry.id);
      // Put back only what this write put there: a later change stays.
      if (from && was !== from) return o;
      return { ...o, entries: to ? (was ? o.entries.map((e) => (e.id === entry.id ? to : e)) : [...o.entries, to]) : rest };
    });
  useSharedLists.setState((s) => ({ owners: swap(s, undefined, entry) }));
  try {
    await writeRecord(owner, 'listItem', entry.id, entry as unknown as Record<string, unknown>);
    return true;
  } catch (e) {
    useSharedLists.setState((s) => ({ owners: swap(s, entry, before) }));
    const refused = (e as { code?: string } | null)?.code === '42501';
    useToast.getState().show({ text: refused ? tlx.notSentAccess : tlx.notSentOffline, action: tlx.ok, onUndo: () => undefined, group: 'not-sent' });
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
  const send = (e: ListItem) => writeShared(me, owner, e, entries().find((x) => x.id === e.id));
  const write = (e: ListItem) => void send(e);
  const change = (id: string, patch: (e: ListItem) => Partial<ListItem>) => {
    const e = entries().find((x) => x.id === id);
    if (e) write({ ...e, ...patch(e), updatedAt: Date.now() });
  };
  const all = (ps: Promise<boolean>[]) => Promise.all(ps).then((oks) => oks.every(Boolean));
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
      const sent = all([...r.added, ...r.merged.map((m) => ({ ...m.after, updatedAt: now }))].map(send));
      const undo = r.added.length ? undefined : () => r.merged.forEach((m) => write({ ...m.before, updatedAt: Date.now() }));
      return { added: r.added.length, merged: r.merged.map((m) => m.after), undo, sent };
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
