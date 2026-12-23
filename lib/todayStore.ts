import AsyncStorage from '@react-native-async-storage/async-storage';
import { useMemo } from 'react';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { saveExtra, useDesign, useDesignStore } from './designStore';
import { planActive } from './look';
import { chosenLayout, cleanLayout, type TodayLayout } from './todayLayout';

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
  const layout = useTodayStore((s) => s.layout);
  const lines = useDesignStore((s) => s.extra?.todayLines);
  const design = useDesign();
  return useMemo(() => chosenLayout(layout, lines, design), [layout, lines, design]);
}

/** Keeps a layout: its lines apart, with the look's other choices. */
export function saveTodayLayout({ lines = [], ...layout }: TodayLayout) {
  useTodayStore.getState().set(layout);
  const { extra, plan } = useDesignStore.getState();
  // Without the plan no size is chosen: nothing to say, so that it starts from the mixed layout one day.
  if (!planActive(plan, Date.now()) && !lines.length && !extra?.todayLines) return;
  if (JSON.stringify(extra?.todayLines) !== JSON.stringify(lines)) void saveExtra({ ...extra, todayLines: lines });
}
