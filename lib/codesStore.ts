import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

const MAX = 300;

type State = {
  /** Names given to scanned codes that were not known: this device only, latest first. */
  names: Record<string, string>;
  remember: (code: string, name: string) => void;
};

export const useCodes = create<State>()(
  persist(
    (set, get) => ({
      names: {},
      remember: (code, name) => {
        const n = name.trim();
        if (!code || !n) return;
        const rest = Object.entries(get().names).filter(([c]) => c !== code).slice(0, MAX - 1);
        set({ names: Object.fromEntries([[code, n], ...rest]) });
      },
    }),
    { name: 'remeed-codes', storage: createJSONStorage(() => AsyncStorage), version: 0 },
  ),
);
