import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { cleanVisits, type Visit } from './visits';

export const visitId = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

type State = {
  /** Null until a first note: nothing to sync before that. */
  visits: Visit[] | null;
  save: (v: Visit) => void;
  remove: (id: string) => void;
};

/** Questions and notes of appointments: synced as settings/visits (lib/sync.ts), never shared with the circle. */
export const useVisits = create<State>()(
  persist(
    (set, get) => ({
      visits: null,
      save: (v) => {
        const list = get().visits ?? [];
        set({ visits: list.some((x) => x.id === v.id) ? list.map((x) => (x.id === v.id ? v : x)) : [...list, v] });
      },
      remove: (id) => set({ visits: (get().visits ?? []).filter((v) => v.id !== id) }),
    }),
    {
      name: 'remeed-visits',
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (s) => ({ visits: s.visits }),
      merge: (saved, cur) => ({ ...cur, visits: cleanVisits(saved) }),
    },
  ),
);
