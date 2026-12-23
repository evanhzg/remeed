import AsyncStorage from '@react-native-async-storage/async-storage';
import { useMemo } from 'react';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { saveExtra, useDesignStore } from './designStore';
import { cleanLayout, cleanLines, DEFAULT_LAYOUT, type TodayLayout } from './todayLayout';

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
export function useTodayLayout(): TodayLayout {
  const layout = useTodayStore((s) => s.layout) ?? DEFAULT_LAYOUT;
  const saved = useDesignStore((s) => s.extra?.todayLines);
  return useMemo(() => {
    const lines = cleanLines(saved);
    return lines.length ? { ...layout, lines } : layout;
  }, [layout, saved]);
}

/** Keeps a layout: its lines apart, with the look's other choices. */
export function saveTodayLayout({ lines = [], ...layout }: TodayLayout) {
  useTodayStore.getState().set(layout);
  const { extra } = useDesignStore.getState();
  if (JSON.stringify(cleanLines(extra?.todayLines)) !== JSON.stringify(lines)) void saveExtra({ ...extra, todayLines: lines });
}
