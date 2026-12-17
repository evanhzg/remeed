import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { Run } from './workout';

type State = { run: Run | null; set: (run: Run | null) => void };

/** The session under way. This device only: it is synced once finished, as a session of its list. */
export const useRun = create<State>()(
  persist((set) => ({ run: null, set: (run) => set({ run }) }), {
    name: 'remeed-workout',
    version: 1,
    storage: createJSONStorage(() => AsyncStorage),
    partialize: (s) => ({ run: s.run }),
  }),
);

/** False until the saved session is loaded. */
export function useRunReady() {
  const [ready, setReady] = useState(() => useRun.persist?.hasHydrated() ?? false);
  useEffect(() => {
    if (useRun.persist.hasHydrated()) setReady(true);
    return useRun.persist.onFinishHydration(() => setReady(true));
  }, []);
  return ready;
}
