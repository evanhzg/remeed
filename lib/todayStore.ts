import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { cleanLayout, DEFAULT_LAYOUT, type TodayLayout } from './todayLayout';

type State = { /** Null until something is changed. */ layout: TodayLayout | null; set: (l: TodayLayout) => void };

export const useTodayStore = create<State>()(
  persist((set) => ({ layout: null, set: (layout) => set({ layout }) }), {
    name: 'remeed-today',
    storage: createJSONStorage(() => AsyncStorage),
    partialize: (s) => ({ layout: s.layout }),
    merge: (saved, cur) => ({ ...cur, layout: cleanLayout((saved as Partial<State> | undefined)?.layout) }),
  }),
);

/** As chosen, whatever the plan allows to draw (see drawnLayout). */
export const useTodayLayout = (): TodayLayout => useTodayStore((s) => s.layout) ?? DEFAULT_LAYOUT;
