import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

/** Which chapters are rolled up on this device. Local only: never synced. */
type State = {
  /** `${goalId}|${chapter}` → true when rolled up */
  folded: Record<string, true>;
  toggle: (key: string) => void;
  /** Rolls up or unrolls all of these. */
  setAll: (keys: string[], folded: boolean) => void;
  /** A renamed chapter stays as it was. */
  rename: (from: string, to: string) => void;
};

export const foldKey = (goalId: string, chapter: string) => `${goalId}|${chapter}`;

export const useChapterFold = create<State>()(
  persist(
    (set, get) => ({
      folded: {},
      toggle: (key) => {
        const next = { ...get().folded };
        if (next[key]) delete next[key];
        else next[key] = true;
        set({ folded: next });
      },
      setAll: (keys, folded) => {
        const next = { ...get().folded };
        for (const k of keys) {
          if (folded) next[k] = true;
          else delete next[k];
        }
        set({ folded: next });
      },
      rename: (from, to) => {
        const next = { ...get().folded };
        if (next[from]) {
          delete next[from];
          next[to] = true;
          set({ folded: next });
        }
      },
    }),
    { name: 'remeed-chapter-fold', version: 1, storage: createJSONStorage(() => AsyncStorage) },
  ),
);
