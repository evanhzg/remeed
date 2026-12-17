import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { type AlertPrefs, cleanAlerts } from './quiet';

type State = { /** Null until something is chosen: nothing is held. */ prefs: AlertPrefs | null; set: (p: AlertPrefs) => void };

/** Quiet hours, synced as settings/alerts: the push function reads them. */
export const useAlertsStore = create<State>()(
  persist((set) => ({ prefs: null, set: (prefs) => set({ prefs }) }), {
    name: 'remeed-alerts',
    storage: createJSONStorage(() => AsyncStorage),
    partialize: (s) => ({ prefs: s.prefs }),
    merge: (saved, cur) => ({ ...cur, prefs: cleanAlerts((saved as Partial<State> | undefined)?.prefs) }),
  }),
);
