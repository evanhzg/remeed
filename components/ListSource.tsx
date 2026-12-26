import { createContext, useContext, useMemo } from 'react';
import { useNow } from '@/components/diabetes';
import { current, periodStart } from '@/lib/chores';
import type { Role } from '@/lib/circle';
import type { List, ListItem, Swap } from '@/lib/lists';
import { useLists } from '@/lib/listsStore';
import { findShared, ownersFor, queueFor, sharedActions, sharedHistory, type SharedStatus, useSharedLists } from '@/lib/sharedLists';
import type { Waiting } from '@/lib/sharedQueue';
import { useWriting } from '@/lib/writingPrefs';

type Fields = Partial<Pick<ListItem, 'text' | 'qty' | 'unit' | 'note' | 'ex' | 'chapter' | 'cat' | 'sub' | 'icon' | 'brand' | 'variant' | 'price'>>;

/**
 * Where a list screen reads and writes: my own lists (lib/listsStore.ts), or a list someone shares
 * with me (lib/sharedLists.ts, written into their records). The screen and its rows are the same.
 */
export type ListSource = {
  list: List;
  /** Every entry this source holds (the rows filter by list). */
  entries: ListItem[];
  /** What the list has had, latest first, for its suggestions. */
  history: string[];
  /** What the last "Clear ticked" took away (my own lists only). */
  cleared?: string[];
  /** Someone else's list: whose, what they let me do, and how fresh the copy is. */
  shared?: { owner: string; name: string; role: Role; status: SharedStatus; at: number | null; /** My changes to this list not on the server yet, or refused. */ queue: Waiting[] };
  /** Tick, put back, at home, "taken instead", edit an entry's text and amount, add. */
  canWrite: boolean;
  /** Only on my own lists: rename, icon, categories, order, delete, duplicate, restock, scan. */
  canManage: boolean;
  tick: (id: string, swap?: Swap) => void;
  putBack: (id: string) => void;
  toggleHome: (id: string) => void;
  clearSwap: (id: string) => void;
  edit: (id: string, patch: Fields) => void;
  /** `undo` is missing when what was added can't be taken back from here (a member never deletes). */
  addTyped: (input: string, extra?: { cat?: string }) => { added: number; merged: ListItem[]; undo?: () => void };
  putAllBack: () => { count: number; undo: () => void };
  addMany: (texts: string[], cat?: string) => { added: number; undo?: () => void };
};

const NO_ENTRIES: ListItem[] = [];
const Ctx = createContext<ListSource | null>(null);
export const ListSourceProvider = Ctx.Provider;

/** The source of the list on screen. */
export function useListSource(): ListSource {
  const src = useContext(Ctx);
  if (!src) throw new Error('useListSource outside a list screen');
  return src;
}

/**
 * The entries as they stand now: on a list that starts over, what was ticked before this period is
 * to do again. Worked out again when the period changes (checked each minute), never written.
 */
export function useCurrentEntries(list: List | undefined, entries: ListItem[]): ListItem[] {
  // A list that never starts over needs no clock: a day apart is as good as never.
  const now = useNow(list?.repeat ? 60_000 : 86_400_000).getTime();
  const period = list?.repeat ? periodStart(list.repeat, now) : 0;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => current(list, entries, Date.now()), [list, entries, period]);
}

/** One of my own lists, from my own store. */
export function useOwnListSource(id: string): ListSource | undefined {
  const list = useLists((s) => s.lists.find((l) => l.id === id));
  const entries = useCurrentEntries(list, useLists((s) => s.entries));
  const history = useLists((s) => s.history[id]);
  const cleared = useLists((s) => s.cleared?.[id]);
  return useMemo(() => {
    if (!list) return undefined;
    const st = () => useLists.getState();
    return {
      list,
      entries,
      history: history ?? [],
      cleared,
      canWrite: true,
      canManage: true,
      tick: (e, swap) => st().tick(e, swap),
      putBack: (e) => st().putBack(e),
      toggleHome: (e) => st().toggleHome(e),
      clearSwap: (e) => st().clearSwap(e),
      edit: (e, patch) => st().edit(e, patch),
      addTyped: (input, extra) => st().addTyped(list.id, input, extra),
      putAllBack: () => st().putAllBack(list.id),
      addMany: (texts, cat) => st().addMany(list.id, texts, cat),
    };
  }, [list, entries, history, cleared]);
}

/** A list `owner` shares with me, from the copy on this phone; changes go to their records. */
export function useSharedListSource(me: string | undefined, owner: string, id: string): ListSource | undefined {
  const owners = useSharedLists((s) => ownersFor(s, me));
  const status = useSharedLists((s) => s.status);
  const at = useSharedLists((s) => s.at);
  const all = useSharedLists((s) => queueFor(s, me));
  const capitalize = useWriting((s) => s.capitalize);
  const found = findShared(owners, owner, id);
  const list = found?.list;
  const o = found?.owner;
  const entries = useCurrentEntries(list, o?.entries ?? NO_ENTRIES);
  return useMemo(() => {
    if (!me || !list || !o) return undefined;
    const queue = all.filter((w) => w.owner === owner && w.entry.listId === list.id);
    return {
      list,
      entries,
      history: sharedHistory(o.entries, list.id),
      shared: { owner, name: o.name, role: o.role, status, at, queue },
      // An editor writes, online or not (offline, it waits on the phone); a viewer only reads.
      canWrite: o.role === 'editor',
      canManage: false,
      ...sharedActions(me, owner, list.id, capitalize),
    };
  }, [me, owner, list, o, entries, status, at, all, capitalize]);
}
