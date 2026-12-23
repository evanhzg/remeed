import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

/** What can be shown as lines or as a grid: the lists, what is on them, the goals. */
export type Shown = 'lists' | 'entries' | 'goals';
/** How Plan is shown on this device. Local only: never synced. */
type State = {
  grid: Partial<Record<Shown, boolean>>;
  setGrid: (what: Shown, on: boolean) => void;
  /** `${listId}|${category}` → true when rolled up */
  folded: Record<string, true>;
  toggle: (key: string) => void;
};

export const usePlanView = create<State>()(
  persist(
    (set, get) => ({
      grid: {},
      setGrid: (what, on) => set({ grid: { ...get().grid, [what]: on } }),
      folded: {},
      toggle: (key) => {
        const { [key]: was, ...rest } = get().folded;
        set({ folded: was ? rest : { ...rest, [key]: true } });
      },
    }),
    { name: 'remeed-plan-view', version: 1, storage: createJSONStorage(() => AsyncStorage), partialize: ({ grid, folded }) => ({ grid, folded }) },
  ),
);
