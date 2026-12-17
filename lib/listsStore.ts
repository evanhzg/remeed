import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { isFr, tpk } from './i18n';
import { typeOf } from './itemTypes';
import { boxWord } from './packs';
import { useStore } from './store';
import {
  type List, type ListItem, type ListKind, listKindFor, moveOrder, needsPharmacy, PHARMACY_SEED_ID, nextOrder, type Parsed, parseEntry, pendingFor, PUT_BACK, redundantSeeds, remember, SEED_PREFIX, sortLists, type Swap, takenPatch,
} from './lists';

const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

type State = {
  lists: List[];
  entries: ListItem[];
  /** Past entry texts per list, for suggestions. This device only. */
  history: Record<string, string[]>;
  seeded: boolean;
  /** The pharmacy list was offered once (never again, even if deleted). Missing on older saves. */
  pharmacySeeded?: boolean;
  seed: () => void;
  /** Creates the Pharmacie list once, when there is a medication, insulin, sensor, site or supply item. */
  ensurePharmacy: () => void;
  /** The first list of this kind, created if there is none. */
  listIdOf: (kind: 'groceries' | 'pharmacy') => string;
  dropRedundantSeeds: () => void;
  addList: (name: string, kind: ListKind) => string;
  renameList: (id: string, name: string) => void;
  removeList: (id: string) => void;
  /** The first groceries list, created if there is none. */
  groceriesId: () => string;
  /** Adds what was typed ("2 lait"); returns the new entry's id. */
  add: (listId: string, input: string, extra?: Partial<Pick<ListItem, 'itemId' | 'qty'>>) => string | undefined;
  edit: (id: string, patch: Partial<Pick<ListItem, 'text' | 'qty' | 'unit' | 'note'>>) => void;
  /** Ticks an entry, optionally noting what was taken instead. */
  tick: (id: string, swap?: Swap) => void;
  /** A taken entry (ticked or at home) goes back to buy. */
  putBack: (id: string) => void;
  clearSwap: (id: string) => void;
  /** Marks an entry as already owned at home, or back to buy. */
  toggleHome: (id: string) => void;
  restocked: (id: string) => void;
  move: (id: string, dir: -1 | 1, siblings: ListItem[]) => void;
  removeEntry: (id: string) => void;
  clearDone: (listId: string) => void;
  /** Puts a stock item on the list its type belongs to (pharmacy or groceries), once; returns that list's id. */
  addStockItem: (itemId: string, name: string, listId?: string) => string | undefined;
};

export const useLists = create<State>()(
  persist(
    (set, get) => {
      const patch = (id: string, p: Partial<ListItem>) =>
        set({ entries: get().entries.map((e) => (e.id === id ? { ...e, ...p, updatedAt: Date.now() } : e)) });
      const newList = (id: string, name: string, kind: ListKind): List => {
        const now = Date.now();
        return { id, name, kind, createdAt: now, updatedAt: now, order: nextOrder(get().lists) };
      };
      return {
        lists: [],
        entries: [],
        history: {},
        seeded: false,
        seed: () => {
          if (get().seeded) return;
          const list = newList(SEED_PREFIX + uid(), isFr ? 'Courses' : 'Groceries', 'groceries');
          set({ lists: [...get().lists, list], seeded: true });
        },
        ensurePharmacy: () => {
          const { lists, pharmacySeeded } = get();
          if (lists.some((l) => l.kind === 'pharmacy')) return void (pharmacySeeded || set({ pharmacySeeded: true }));
          if (pharmacySeeded || !needsPharmacy(useStore.getState().items.map(typeOf))) return;
          const list: List = { ...newList(PHARMACY_SEED_ID, isFr ? 'Pharmacie' : 'Pharmacy', 'pharmacy'), icon: 'medkit-outline' };
          set({ lists: [...lists, list], pharmacySeeded: true });
        },
        listIdOf: (kind) => {
          const found = sortLists(get().lists).find((l) => l.kind === kind);
          if (found) return found.id;
          return kind === 'groceries' ? get().groceriesId() : get().addList(isFr ? 'Pharmacie' : 'Pharmacy', 'pharmacy');
        },
        dropRedundantSeeds: () => {
          const drop = redundantSeeds(get().lists, get().entries);
          if (drop.length) set({ lists: get().lists.filter((l) => !drop.includes(l.id)) });
        },
        addList: (name, kind) => {
          const id = uid();
          set({ lists: [...get().lists, newList(id, name.trim(), kind)] });
          return id;
        },
        renameList: (id, name) => {
          if (!name.trim()) return;
          set({ lists: get().lists.map((l) => (l.id === id ? { ...l, name: name.trim(), updatedAt: Date.now() } : l)) });
        },
        removeList: (id) =>
          set({ lists: get().lists.filter((l) => l.id !== id), entries: get().entries.filter((e) => e.listId !== id) }),
        groceriesId: () => {
          const found = sortLists(get().lists).find((l) => l.kind === 'groceries');
          return found?.id ?? get().addList(isFr ? 'Courses' : 'Groceries', 'groceries');
        },
        add: (listId, input, extra) => {
          const parsed: Parsed = parseEntry(input);
          if (!parsed.text) return undefined;
          const id = uid();
          const now = Date.now();
          const { entries, history, lists } = get();
          const entry: ListItem = {
            ...parsed,
            ...extra,
            id,
            listId,
            done: false,
            createdAt: now,
            updatedAt: now,
            order: nextOrder(entries.filter((e) => e.listId === listId)),
          };
          set({
            entries: [...entries, entry],
            history: { ...history, [listId]: remember(history[listId] ?? [], parsed.text) },
            // A list that has been used is no longer a disposable first list.
            lists: lists.map((l) => (l.id === listId && l.updatedAt === l.createdAt ? { ...l, updatedAt: Math.max(now, l.createdAt + 1) } : l)),
          });
          return id;
        },
        edit: (id, p) => patch(id, p),
        tick: (id, swap) => patch(id, takenPatch(Date.now(), swap)),
        putBack: (id) => patch(id, PUT_BACK),
        clearSwap: (id) => patch(id, { swap: undefined }),
        toggleHome: (id) => {
          const e = get().entries.find((x) => x.id === id);
          if (e) patch(id, { home: !e.home });
        },
        restocked: (id) => patch(id, { restockedAt: Date.now() }),
        move: (id, dir, siblings) => {
          const order = moveOrder(siblings, id, dir);
          if (order !== undefined) patch(id, { order });
        },
        removeEntry: (id) => set({ entries: get().entries.filter((e) => e.id !== id) }),
        clearDone: (listId) => set({ entries: get().entries.filter((e) => !(e.listId === listId && e.done)) }),
        addStockItem: (itemId, name, chosen) => {
          const item = useStore.getState().items.find((i) => i.id === itemId);
          const kind = listKindFor(item ? typeOf(item) : 'other');
          const there = pendingFor(get().entries, get().lists.filter((l) => l.kind === 'groceries' || l.kind === 'pharmacy' || l.id === chosen).map((l) => l.id), itemId);
          if (there) return there.listId;
          const listId = chosen && get().lists.some((l) => l.id === chosen) ? chosen : get().listIdOf(kind);
          // The name is taken as it is: "Capteur 2 jours" is not a quantity. An item bought by the box asks for one box.
          const id = get().add(listId, name, { itemId });
          if (id) patch(id, item?.box ? { text: name, qty: 1, unit: boxWord(item.box.label, 1, tpk.words) } : { text: name, qty: undefined, unit: undefined });
          return listId;
        },
      };
    },
    {
      name: 'remeed-lists',
      storage: createJSONStorage(() => AsyncStorage),
      onRehydrateStorage: () => (state) => {
        state?.seed();
        // Items may load a moment after the lists: look again once they are there.
        if (useStore.persist.hasHydrated()) state?.ensurePharmacy();
        else useStore.persist.onFinishHydration(() => useLists.getState().ensurePharmacy());
      },
    },
  ),
);

/** False until the saved lists are loaded. */
export function useListsReady() {
  const [ready, setReady] = useState(() => useLists.persist?.hasHydrated() ?? false);
  useEffect(() => {
    if (useLists.persist.hasHydrated()) setReady(true);
    return useLists.persist.onFinishHydration(() => setReady(true));
  }, []);
  return ready;
}
