import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { cleanModes, type Modes, type Sick, type Trip } from './modes';

const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

type State = {
  /** Null until a first trip or sick day: nothing to sync before that. */
  modes: Modes | null;
  setSick: (sick: Sick | undefined) => void;
  setPlan: (plan: string) => void;
  saveTrip: (t: Omit<Trip, 'id'> & { id?: string }) => string;
  removeTrip: (id: string) => void;
};

/** Sick days and trips: synced as settings/modes (lib/sync.ts). */
export const useModes = create<State>()(
  persist(
    (set, get) => ({
      modes: null,
      setSick: (sick) => {
        const { sick: _old, ...rest } = get().modes ?? { trips: [] };
        set({ modes: { ...rest, ...(sick ? { sick } : {}) } });
      },
      setPlan: (plan) => {
        const { plan: _old, ...rest } = get().modes ?? { trips: [] };
        set({ modes: { ...rest, ...(plan.trim() ? { plan: plan.trim() } : {}) } });
      },
      saveTrip: ({ id = uid(), ...t }) => {
        const m = get().modes ?? { trips: [] };
        const next = { ...t, id };
        set({ modes: { ...m, trips: m.trips.some((x) => x.id === id) ? m.trips.map((x) => (x.id === id ? next : x)) : [...m.trips, next] } });
        return id;
      },
      removeTrip: (id) => {
        const m = get().modes ?? { trips: [] };
        set({ modes: { ...m, trips: m.trips.filter((x) => x.id !== id) } });
      },
    }),
    {
      name: 'remeed-modes',
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (s) => ({ modes: s.modes }),
      merge: (saved, cur) => ({ ...cur, modes: cleanModes((saved as { modes?: unknown } | undefined)?.modes) }),
    },
  ),
);
