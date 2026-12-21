import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { cleanEmergency, type Emergency } from './emergency';

type State = {
  /** Null until it is filled in: nothing to sync before that. */
  card: Emergency | null;
  save: (card: Emergency) => void;
};

/** The emergency card: synced as settings/emergency (lib/sync.ts), never shared with the circle. */
export const useEmergency = create<State>()(
  persist(
    (set) => ({ card: null, save: (card) => set({ card: cleanEmergency(card) }) }),
    {
      name: 'remeed-emergency',
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (s) => ({ card: s.card }),
      merge: (saved, cur) => ({ ...cur, card: cleanEmergency((saved as Partial<State> | undefined)?.card) }),
    },
  ),
);
