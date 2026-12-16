import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { migrateItems, pushSite, typeOf } from './itemTypes';
import type { Item } from './predict';

// Local-first store. Supabase sync (shared inventories, family alerts) plugs in
// behind these same actions in milestone M2.

export type MoveReason = 'use' | 'restock' | 'change' | 'correct';
export type Move = { id: string; itemId: string; delta: number; reason: MoveReason; at: number };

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

type State = {
  items: Item[];
  moves: Move[];
  add: (t: Template, name: string, qty: number, extra?: Partial<Item>) => string;
  update: (id: string, patch: Partial<Item>) => void;
  remove: (id: string) => void;
  bump: (id: string, delta: number, reason?: MoveReason) => void;
  /** Replace a sensor/site/container: stock −1, change time (default now), site and opening date. */
  markChanged: (id: string, opts?: { at?: number; site?: string }) => void;
};

export const useStore = create<State>()(
  persist(
    (set, get) => ({
      items: [],
      moves: [],
      add: (t, name, qty, extra) => {
        const id = uid();
        const { key: _k, ...rest } = t;
        const now = Date.now();
        const item: Item = {
          ...rest,
          id,
          name: name.trim() || t.name || 'Item',
          qty,
          createdAt: now,
          lastChangedAt: t.changeEveryDays ? now : undefined,
          ...extra,
        };
        set({ items: [...get().items, item] });
        return id;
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
        set({
          items: get().items.map((i) => (i.id === id ? { ...i, qty: Math.max(0, i.qty + delta) } : i)),
          moves: [{ id: uid(), itemId: id, delta, reason: r, at: Date.now() }, ...get().moves].slice(0, 2000),
        });
      },
      markChanged: (id, opts) => {
        const now = opts?.at ?? Date.now();
        set({
          items: get().items.map((i) => {
            if (i.id !== id) return i;
            const type = typeOf(i);
            const details = { ...i.details };
            if (type === 'insulin') details.openedAt = now; // the new container is opened
            else if (opts?.site || details.sites) details.sites = pushSite(details.sites, opts?.site);
            return { ...i, qty: Math.max(0, i.qty - 1), lastChangedAt: now, details };
          }),
          moves: [{ id: uid(), itemId: id, delta: -1, reason: 'change' as const, at: now }, ...get().moves].slice(0, 2000),
        });
      },
    }),
    {
      name: 'remeed-v1',
      storage: createJSONStorage(() => AsyncStorage),
      // v1: items got a `type` (inferred from their name/icon). Ids and other fields are kept.
      version: 1,
      migrate: (persisted) => {
        const s = (persisted ?? {}) as Partial<State>;
        return { ...s, items: migrateItems(s.items), moves: s.moves ?? [] } as State;
      },
    },
  ),
);
