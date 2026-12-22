import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { Host } from './household';

/**
 * Which stock this device last showed, and who shares theirs: names only, so the choice is there
 * without waiting. What is in their stock is read online each time, never kept here.
 */
export const useHousehold = create<{ me: string | null; side: string | null; hosts: Host[]; setSide: (side: string | null) => void; setHosts: (me: string, hosts: Host[]) => void }>()(
  persist(
    (set) => ({
      me: null,
      side: null,
      hosts: [],
      setSide: (side) => set({ side }),
      // A side that isn't among them (another account, a share that ended) is my own stock: see sideOf.
      setHosts: (me, hosts) => set({ me, hosts }),
    }),
    { name: 'remeed-household', version: 1, storage: createJSONStorage(() => AsyncStorage), partialize: ({ me, side, hosts }) => ({ me, side, hosts }) as never },
  ),
);
