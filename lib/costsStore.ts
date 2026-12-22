import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { type Cost, cleanCosts } from './costs';

const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

type State = {
  /** Null until a first cost: nothing to sync before that. */
  costs: Cost[] | null;
  save: (c: Omit<Cost, 'id'> & { id?: string }) => string;
  patch: (id: string, p: Partial<Cost>) => void;
  remove: (id: string) => Cost | undefined;
};

/** Health costs and refunds: synced as settings/costs (lib/sync.ts). */
export const useCosts = create<State>()(
  persist(
    (set, get) => ({
      costs: null,
      save: ({ id = uid(), ...c }) => {
        const list = (get().costs ?? []).filter((x) => x.id !== id);
        set({ costs: cleanCosts([{ ...c, id }, ...list]) ?? [] });
        return id;
      },
      patch: (id, p) => set({ costs: cleanCosts((get().costs ?? []).map((x) => (x.id === id ? { ...x, ...p } : x))) ?? [] }),
      remove: (id) => {
        const gone = get().costs?.find((x) => x.id === id);
        set({ costs: (get().costs ?? []).filter((x) => x.id !== id) });
        return gone;
      },
    }),
    {
      name: 'remeed-costs',
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (s) => ({ costs: s.costs }),
      merge: (saved, cur) => ({ ...cur, costs: cleanCosts((saved as { costs?: unknown } | undefined)?.costs) }),
    },
  ),
);
