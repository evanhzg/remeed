import { useFocusEffect } from 'expo-router';
import { MOVES_READ } from './predict';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Share } from './circle';
import { circlesIBelong, myShareIn, names, watchOwner, writeRecord } from './circleApi';
import { hostsOf, type Pending, withPending } from './household';
import { useHousehold } from './householdStore';
import { typeOf } from './itemTypes';
import { type List, type ListItem, listKindFor, nextOrder, pendingFor, sortLists } from './lists';
import type { Item } from './predict';
import type { Move, MoveReason } from './store';
import { supabase } from './supabase';
import { offerBack } from './sharedUndo';

// Someone else's stock, online: read when shown, changed by the server (public.stock_change),
// and never copied into this phone's own stores.

const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
const SLOW_MS = 12_000;
const FRESH_MS = 60_000;

type Trouble = 'offline' | 'gone' | 'failed';
/** Why a call failed: no network, no longer allowed (or no longer there), or the server. */
function troubleOf(e: unknown): Trouble {
  const code = (e as { code?: string } | null)?.code;
  if (code === 'P0002' || code === '42501') return 'gone';
  if (!code || (typeof navigator !== 'undefined' && navigator.onLine === false)) return 'offline';
  return 'failed';
}
const inTime = <T,>(p: Promise<T>): Promise<T> => Promise.race([p, new Promise<never>((_r, no) => setTimeout(() => no(new Error('slow')), SLOW_MS))]);

const rows = async <T,>(q: PromiseLike<{ data: unknown; error: unknown }>): Promise<T[]> => {
  const { data, error } = await q;
  if (error) throw error;
  return ((data ?? []) as { data: T }[]).map((r) => r.data);
};
const recs = (owner: string, store: string) => supabase.from('records').select('id,data').eq('user_id', owner).eq('store', store).eq('deleted', false);

export type Change = { reason?: MoveReason; boxes?: number; reminderId?: string; occurrence?: string };

/** Adds to (or takes from) an item of someone's stock; returns it as it is now. */
export async function stockChange(owner: string, itemId: string, delta: number, change: Change = {}, id = uid()): Promise<Item> {
  const { reason = delta < 0 ? 'use' : 'restock', ...rest } = change;
  const { data, error } = await supabase.rpc('stock_change', { p_owner: owner, p_item: itemId, p_delta: delta, p_move: { id, reason, ...rest } });
  if (error) throw error;
  return (data as { item: Item }).item;
}

/** An item added to someone's stock, and who added it in its history. */
export async function addShared(owner: string, item: Item) {
  await writeRecord(owner, 'item', item.id, item);
  if (item.qty <= 0) return;
  const id = uid();
  const move: Move = { id, itemId: item.id, delta: item.qty, reason: 'restock', at: Date.now() };
  // The item is there: a missing line of history is no reason to say it failed.
  await writeRecord(owner, 'move', id, move).catch(() => undefined);
}

/** The latest moves of one item, newest first. `at` is epoch ms, always 13 digits: text order is time order. */
export const sharedMoves = (owner: string, itemId: string, limit: number) => rows<Move>(recs(owner, 'move').eq('data->>itemId', itemId).order('data->>at', { ascending: false }).limit(limit));

/** Who shares their stock with me, asked again each time the screen shows; offline, those last known. */
export function useHosts(me: string | undefined) {
  const saved = useHousehold();
  useFocusEffect(
    useCallback(() => {
      if (me) circlesIBelong(me).then((c) => useHousehold.getState().setHosts(me, hostsOf(c)), () => undefined);
    }, [me]),
  );
  return me && saved.me === me ? saved.hosts : [];
}

const known = new Map<string, string>();
/** Names of the people who changed something, read once and kept for the session. */
export function useNames(ids: (string | undefined)[]): Record<string, string> {
  const key = [...new Set(ids.filter((i): i is string => !!i))].sort().join(',');
  const [, again] = useState(0);
  useEffect(() => {
    const missing = key.split(',').filter((i) => i && !known.has(i));
    if (!missing.length) return;
    let alive = true;
    names(missing).then((r) => {
      for (const [id, name] of Object.entries(r)) known.set(id, name);
      if (alive) again((n) => n + 1);
    }, () => undefined);
    return () => {
      alive = false;
    };
  }, [key]);
  return Object.fromEntries(key.split(',').flatMap((i) => (known.has(i) ? [[i, known.get(i)!]] : [])));
}

type State = { status: 'loading' | 'ready' | 'offline' | 'failed' | 'none'; share: Share | null; items: Item[]; /** Recent history, for what is probably left. */ moves: Move[]; lists: List[]; entries: ListItem[]; name: string };
const EMPTY: State = { status: 'loading', share: null, items: [], moves: [], lists: [], entries: [], name: '' };

/** Someone's stock while a screen shows it: up to date, or nothing at all. */
export function useSharedStock(owner: string, me: string) {
  const [state, setState] = useState<State>(EMPTY);
  const [pending, setPending] = useState<Pending[]>([]);
  /** The last change that didn't go through. */
  const [trouble, setTrouble] = useState<Trouble | null>(null);
  /** Bumped by each answer to a change: a read begun before it may be older. */
  const turn = useRef(0);
  const readAt = useRef(0);
  const queue = useRef<Promise<unknown>>(Promise.resolve());

  const load = useCallback(async (): Promise<void> => {
    const mine = turn.current;
    // Known to be offline: said at once, not after the client's own retries.
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return setState({ ...EMPTY, status: 'offline' });
    try {
      const next = await inTime(
        (async (): Promise<State> => {
          const share = await myShareIn(owner, me);
          if (!share?.scopes.includes('stock')) return { ...EMPTY, status: 'none' };
          const lists = share.scopes.includes('lists') && share.role === 'editor';
          const [items, moves, who, l, e] = await Promise.all([
            rows<Item>(recs(owner, 'item')),
            rows<Move>(recs(owner, 'move').order('data->>at', { ascending: false }).limit(MOVES_READ)),
            names([owner]),
            lists ? rows<List>(recs(owner, 'list')) : [],
            // Only what is still to get, and stands for a stock item.
            lists ? rows<ListItem>(recs(owner, 'listItem').eq('data->>done', 'false').not('data->>itemId', 'is', null)) : [],
          ]);
          return { status: 'ready', share, items, moves, lists: l, entries: e, name: who[owner] ?? '' };
        })(),
      );
      if (mine !== turn.current) return load();
      readAt.current = Date.now();
      setState(next);
    } catch (e) {
      // What was shown is no longer sure: better nothing than an old quantity.
      setState({ ...EMPTY, status: troubleOf(e) === 'offline' ? 'offline' : 'failed' });
    }
  }, [owner, me]);

  useFocusEffect(
    useCallback(() => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const soon = () => {
        clearTimeout(timer);
        timer = setTimeout(() => void load(), 500);
      };
      if (Date.now() - readAt.current > FRESH_MS) setState(EMPTY);
      void load();
      const stop = watchOwner(owner, soon, `stock:${owner}:${uid()}`);
      // Realtime says nothing of an item its owner now keeps to themselves: read again now and then.
      const every = setInterval(() => (typeof document === 'undefined' || document.visibilityState === 'visible') && void load(), FRESH_MS);
      const seen = () => document.visibilityState === 'visible' && void load();
      const off = () => setState({ ...EMPTY, status: 'offline' });
      if (typeof document !== 'undefined') {
        document.addEventListener('visibilitychange', seen);
        window.addEventListener('online', soon);
        window.addEventListener('offline', off);
      }
      return () => {
        stop();
        clearTimeout(timer);
        clearInterval(every);
        if (typeof document !== 'undefined') {
          document.removeEventListener('visibilitychange', seen);
          window.removeEventListener('online', soon);
          window.removeEventListener('offline', off);
        }
      };
    }, [load, owner]),
  );

  const put = (item: Item) => setState((s) => ({ ...s, items: s.items.map((i) => (i.id === item.id ? item : i)) }));
  /** One after the other, so each answer is newer than the one before. True once the server has it. */
  const send = (fn: () => Promise<void>): Promise<boolean> => {
    const done = queue.current.then(async () => {
      try {
        await inTime(fn());
        turn.current++;
        setTrouble(null);
        return true;
      } catch (e) {
        turn.current++;
        setTrouble(troubleOf(e));
        void load();
        return false;
      }
    });
    queue.current = done;
    return done;
  };

  /** Shown at once; the server counts it, whatever others do meanwhile. */
  const apply = (itemId: string, delta: number, extra?: Change, then?: (after: Item, move: string) => void): Promise<boolean> => {
    const move = uid();
    setPending((p) => [...p, { move, itemId, delta }]);
    return send(async () => {
      const after = await stockChange(owner, itemId, delta, extra, move);
      put(after);
      then?.(after, move);
    }).finally(() => setPending((p) => p.filter((x) => x.move !== move)));
  };

  /** The same, then offered back: a member's move stays in the history, so "undo" is the opposite change. */
  const change = (itemId: string, delta: number, extra?: Change): Promise<boolean> =>
    apply(itemId, delta, extra, (after, move) =>
      void offerBack({
        group: `shared:${owner}/${itemId}`,
        delta,
        after,
        shortOf: async () => (await rows<Move>(recs(owner, 'move').eq('id', move)))[0]?.short ?? 0,
        // Not a 'correct': that one says the shelf was counted (lib/predict.ts).
        giveBack: (amount) => void apply(itemId, amount),
      }),
    );

  const edit = (itemId: string, patch: { minQty?: number; expiresAt?: number }) =>
    send(async () => {
      const { data, error } = await supabase.rpc('stock_edit', { p_owner: owner, p_item: itemId, p_patch: patch });
      if (error) throw error;
      put(data as Item);
    });

  const add = (item: Item) =>
    send(async () => {
      await addShared(owner, item);
      setState((s) => ({ ...s, items: [...s.items.filter((i) => i.id !== item.id), item] }));
    });

  const buying = state.lists.filter((l) => l.kind === 'pharmacy' || l.kind === 'groceries');
  /** The host's list this item is bought from, if they share it; `on` once it asks for it. */
  const listFor = (item: Item): { list: List; on: boolean } | null => {
    const there = pendingFor(state.entries, buying.map((l) => l.id), item.id);
    const list = there ? buying.find((l) => l.id === there.listId) : sortLists(buying).find((l) => l.kind === listKindFor(typeOf(item), item.name));
    return list ? { list, on: !!there } : null;
  };
  const toList = (item: Item, words: Partial<ListItem> & { text: string }) =>
    send(async () => {
      const list = listFor(item)?.list;
      if (!list) return;
      // Someone may have put it there a moment ago.
      const open = await rows<ListItem>(recs(owner, 'listItem').eq('data->>listId', list.id).eq('data->>done', 'false'));
      let entry = open.find((e) => e.itemId === item.id);
      if (!entry) {
        const now = Date.now();
        entry = { ...words, id: uid(), listId: list.id, itemId: item.id, done: false, addedBy: me, createdAt: now, updatedAt: now, order: nextOrder(open) };
        await writeRecord(owner, 'listItem', entry.id, entry);
      }
      const added = entry;
      setState((s) => ({ ...s, entries: [...s.entries.filter((e) => e.id !== added.id), added] }));
    });

  const items = useMemo(() => withPending(state.items, pending), [state.items, pending]);
  return { ...state, items, editor: state.share?.role === 'editor', trouble, load, change, edit, add, listFor, toList };
}
export type SharedStock = ReturnType<typeof useSharedStock>;
