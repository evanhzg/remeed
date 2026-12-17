import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { useCare, useHasDiabetes } from './careStore';
import { cleanPrefs, defaultPrefs, type WidgetPrefs } from './widgetPrefs';

type State = { /** Null until something is changed: the widget then shows its defaults. */ prefs: WidgetPrefs | null; set: (p: WidgetPrefs) => void };

export const useWidgetStore = create<State>()(
  persist((set) => ({ prefs: null, set: (prefs) => set({ prefs }) }), {
    name: 'remeed-widget',
    storage: createJSONStorage(() => AsyncStorage),
    partialize: (s) => ({ prefs: s.prefs }),
    merge: (saved, cur) => ({ ...cur, prefs: cleanPrefs((saved as Partial<State> | undefined)?.prefs) }),
  }),
);

export function useWidgetPrefs(): WidgetPrefs {
  const prefs = useWidgetStore((s) => s.prefs);
  const diabetes = useHasDiabetes();
  const checks = useCare((s) => !!s.care?.measures.length);
  return prefs ?? defaultPrefs(diabetes, checks);
}
