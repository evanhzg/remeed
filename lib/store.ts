import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { migrateItems, pushSite, typeOf } from './itemTypes';
import type { Pack, Restock } from './packs';
import { type Item, MOVES_KEPT } from './predict';
import { applyUse, planUndo, planUse, type Planned } from './consume';
import { dropChanges, redateChange, type Replaced } from './changes';

// Local-first store. Supabase sync (shared inventories, family alerts) plugs in
// behind these same actions in milestone M2.

export type MoveReason = 'use' | 'restock' | 'change' | 'correct';
export type Move = {
  id: string;
  itemId: string;
  delta: number;
  reason: MoveReason;
  at: number;
  /** Restocked as this many boxes (display only). */
  boxes?: number;
  /** A `use` made by marking a reminder done: which one and which occurrence ('YYYY-MM-DD HH:mm'), so it counts once. */
  reminderId?: string;
  occurrence?: string;
  /** What the stock could not give (it was at 0): undoing puts back only what was taken. */
  short?: number;
  /** What a `change` replaced, so that undoing it brings the dates and sites back. */
  was?: Replaced;
  /** A restock from ticking an entry of this list, or from a pack. */
  listId?: string;
  pack?: boolean;
  /** The member of the circle who made it (set by the server, never here); none = the owner. */
  by?: string;
};

export type Template = Omit<Item, 'id' | 'createdAt' | 'qty' | 'lastChangedAt'> & { key: string };

export const TEMPLATES: Template[] = [
  { key: 'cgm', type: 'sensor', name: 'CGM sensor', icon: 'pulse', unit: 'pcs', minQty: 1, changeEveryDays: 14, leadDays: 7 },
  { key: 'site', type: 'pumpSite', name: 'Pump site', icon: 'git-commit', unit: 'pcs', minQty: 3, changeEveryDays: 3, leadDays: 7 },
  { key: 'pen', type: 'insulin', name: 'Insulin pen', icon: 'eyedrop', unit: 'pens', minQty: 2, usagePerDay: 0.2, leadDays: 10 },
  { key: 'needle', type: 'supply', name: 'Pen needles', icon: 'remove', unit: 'pcs', minQty: 20, usagePerDay: 4, leadDays: 7 },
  { key: 'strip', type: 'supply', name: 'Test strips', icon: 'barcode', unit: 'pcs', minQty: 25, usagePerDay: 4, leadDays: 7 },
  { key: 'pill', type: 'medication', name: 'Pills', icon: 'medical', unit: 'pills', minQty: 7, usagePerDay: 1, leadDays: 7 },
  { key: 'custom', type: 'other', name: '', icon: 'cube', unit: 'pcs', minQty: 1, leadDays: 3 },
];

const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

/** A new item from a template, not yet in anyone's stock. */
export function makeItem(t: Template, name: string, qty: number, extra?: Partial<Item>): Item {
  const { key: _k, ...rest } = t;
  const now = Date.now();
  return {
    ...rest,
    id: uid(),
    name: name.trim() || t.name || 'Item',
    qty,
    createdAt: now,
    lastChangedAt: t.changeEveryDays ? now : undefined,
    ...extra,
  };
}

type State = {
  items: Item[];
  moves: Move[];
  /** Kits of several items. Missing until the first one is saved (see lib/sync). */
  packs?: Pack[];
  savePack: (pack: Omit<Pack, 'id'> & { id?: string }) => void;
  removePack: (id: string) => void;
  /** Several restocks as one action; returns the move ids for `undoMoves`. */
  restock: (rows: Restock[]) => string[];
  /** Deletes moves and puts back what they took or added; for a change, the date and site before it too. */
  undoMoves: (ids: string[]) => void;
  /** A change was made at another time than recorded. */
  redate: (moveId: string, at: number) => void;
  /**
   * An intake (or any use tied to a reminder): takes `uses` out of the item and records the move,
   * both in one update. Nothing happens, and null comes back, when that reminder occurrence is already counted.
   */
  consume: (u: { itemId: string; uses: number; reminderId?: string; occurrence?: string; at?: number }) => Planned['move'] | null;
  /** Reverses a `consume`: deletes its move and gives back what it took. */
  unconsume: (match: { id: string } | { reminderId: string; occurrence: string }) => boolean;
  add: (t: Template, name: string, qty: number, extra?: Partial<Item>) => string;
  update: (id: string, patch: Partial<Item>) => void;
  remove: (id: string) => void;
  /** Returns the move's id, for `undoMoves`. */
  bump: (id: string, delta: number, reason?: MoveReason) => string;
  /** Replace a sensor/site/container: stock −1, change time (default now), site and opening date. */
  markChanged: (id: string, opts?: { at?: number; site?: string }) => string;
  /** The real number, counted now: the estimate starts again from it. Returns the move's id, for `undoMoves`. */
  recount: (id: string, qty: number) => string;
};

export const useStore = create<State>()(
  persist(
    (set, get) => ({
      items: [],
      moves: [],
      savePack: (pack) => {
        const packs = get().packs ?? [];
        const saved: Pack = { ...pack, id: pack.id ?? uid() };
        set({ packs: packs.some((p) => p.id === saved.id) ? packs.map((p) => (p.id === saved.id ? saved : p)) : [...packs, saved] });
      },
      removePack: (id) => set({ packs: (get().packs ?? []).filter((p) => p.id !== id) }),
      restock: (rows) => {
        const at = Date.now();
        const added: Move[] = rows
          .filter((r) => r.delta > 0 && get().items.some((i) => i.id === r.itemId))
          .map((r) => ({
            id: uid(),
            itemId: r.itemId,
            delta: r.delta,
            reason: 'restock' as const,
            at,
            ...(r.boxes ? { boxes: r.boxes } : {}),
            ...(r.listId ? { listId: r.listId } : {}),
            ...(r.pack ? { pack: true } : {}),
          }));
        set({
          items: get().items.map((i) => {
            const plus = added.reduce((n, m) => (m.itemId === i.id ? n + m.delta : n), 0);
            return plus ? { ...i, qty: i.qty + plus } : i;
          }),
          moves: [...added, ...get().moves].slice(0, MOVES_KEPT),
        });
        return added.map((m) => m.id);
      },
      undoMoves: (ids) => set(dropChanges(get().items, get().moves, ids)),
      redate: (moveId, at) => set(redateChange(get().items, get().moves, moveId, at)),
      consume: (u) => {
        const plan = planUse(get().items, get().moves, { ...u, id: uid(), at: u.at ?? Date.now() });
        if (!plan) return null;
        set({ items: plan.items, moves: plan.moves });
        return plan.move;
      },
      unconsume: (match) => {
        const plan = planUndo(get().items, get().moves, match);
        if (!plan) return false;
        set({ items: plan.items, moves: plan.moves });
        return true;
      },
      add: (t, name, qty, extra) => {
        const item = makeItem(t, name, qty, extra);
        set({ items: [...get().items, item] });
        return item.id;
      },
      update: (id, patch) =>
        set({ items: get().items.map((i) => (i.id === id ? { ...i, ...patch } : i)) }),
      remove: (id) =>
        set({
          items: get().items.filter((i) => i.id !== id),
          moves: get().moves.filter((m) => m.itemId !== id),
        }),
      bump: (id, delta, reason) => {
        const r: MoveReason = reason ?? (delta < 0 ? 'use' : 'restock');
        const item = get().items.find((i) => i.id === id);
        const { qty, short } = applyUse(item?.qty ?? 0, -delta);
        const move: Move = { id: uid(), itemId: id, delta, reason: r, at: Date.now(), ...(short ? { short } : {}) };
        set({
          items: get().items.map((i) => (i.id === id ? { ...i, qty } : i)),
          moves: [move, ...get().moves].slice(0, MOVES_KEPT),
        });
        return move.id;
      },
      markChanged: (id, opts) => {
        const now = opts?.at ?? Date.now();
        const move: Move = { id: uid(), itemId: id, delta: -1, reason: 'change', at: now };
        set({
          items: get().items.map((i) => {
            if (i.id !== id) return i;
            const type = typeOf(i);
            const details = { ...i.details };
            move.was = { lastChangedAt: i.lastChangedAt, openedAt: details.openedAt, sites: details.sites, ...(opts?.site ? { site: opts.site } : {}) };
            if (type === 'insulin') details.openedAt = now; // the new container is opened
            else if (opts?.site || details.sites) details.sites = pushSite(details.sites, opts?.site);
            const { qty, short } = applyUse(i.qty, 1);
            if (short) move.short = short;
            return { ...i, qty, lastChangedAt: now, details };
          }),
          moves: [move, ...get().moves].slice(0, MOVES_KEPT),
        });
        return move.id;
      },
      recount: (id, qty) => {
        const at = Date.now();
        const item = get().items.find((i) => i.id === id);
        const move: Move = { id: uid(), itemId: id, delta: Math.round((qty - (item?.qty ?? 0)) * 1000) / 1000, reason: 'correct', at, was: { countedAt: item?.countedAt, coveredTo: item?.coveredTo } };
        set({
          items: get().items.map((i) => (i.id === id ? { ...i, qty, countedAt: at, coveredTo: at } : i)),
          moves: [move, ...get().moves].slice(0, MOVES_KEPT),
        });
        return move.id;
      },
    }),
    {
      name: 'remeed-v1',
      storage: createJSONStorage(() => AsyncStorage),
      // v1: items got a `type` (inferred from their name/icon). Ids and other fields are kept.
      // v2: optional `items[].box`, `moves[].boxes` and `packs`; nothing to convert.
      version: 2,
      migrate: (persisted) => {
        const s = (persisted ?? {}) as Partial<State>;
        return { ...s, items: migrateItems(s.items), moves: s.moves ?? [] } as State;
      },
    },
  ),
);
