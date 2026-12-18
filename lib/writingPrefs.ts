import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

/** How typed things are written: list entries start with a capital unless turned off. On this device. */
type State = { capitalize: boolean; setCapitalize: (on: boolean) => void };

export const useWriting = create<State>()(
  persist((set) => ({ capitalize: true, setCapitalize: (capitalize) => set({ capitalize }) }), {
    name: 'remeed-writing',
    storage: createJSONStorage(() => AsyncStorage),
    partialize: (s) => ({ capitalize: s.capitalize }),
  }),
);
