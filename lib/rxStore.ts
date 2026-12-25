import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { dayOf } from './itemTypes';
import { cleanRx, pickUp, type Rx } from './prescriptions';
import { rxLinks } from './rxLink';
import { useStore } from './store';

const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

type State = {
  /** Null until a first prescription: nothing to sync before that. */
  list: Rx[] | null;
  save: (rx: Omit<Rx, 'id'> & { id?: string }) => string;
  remove: (id: string) => void;
  /** Marks a pick-up done that day; returns the prescription as it was, to undo. */
  pick: (id: string, day: string) => Rx | null;
};

/** Prescriptions: synced as settings/prescriptions (lib/sync.ts). */
export const useRx = create<State>()(
  persist(
    (set, get) => ({
      list: null,
      save: ({ id = uid(), ...rx }) => {
        const list = get().list ?? [];
        const next = { ...rx, id };
        set({ list: list.some((r) => r.id === id) ? list.map((r) => (r.id === id ? next : r)) : [...list, next] });
        return id;
      },
      remove: (id) => set({ list: (get().list ?? []).filter((r) => r.id !== id) }),
      pick: (id, day) => {
        const before = get().list?.find((r) => r.id === id);
        if (!before) return null;
        set({ list: get().list!.map((r) => (r.id === id ? pickUp(r, day) : r)) });
        return before;
      },
    }),
    {
      name: 'remeed-prescriptions',
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (s) => ({ list: s.list }),
      merge: (saved, cur) => ({ ...cur, list: cleanRx(saved) }),
    },
  ),
);

// Whatever changed the records or the stock (a form, a pick-up, the sync), the medicines say the same.
function link() {
  // No list yet (not read, or never one on this device) says nothing of what another device wrote.
  const { list } = useRx.getState();
  if (!list) return;
  for (const { id, details } of rxLinks(useStore.getState().items, list, dayOf(Date.now()))) useStore.getState().update(id, { details });
}
useRx.subscribe((s, prev) => s.list !== prev.list && link());
useStore.subscribe((s, prev) => s.items !== prev.items && link());
