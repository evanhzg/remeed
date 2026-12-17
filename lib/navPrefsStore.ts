import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { isStockSort, type StockSort } from './stockView';
import { cleanTabs, DEFAULT_TABS, isNavId, type NavId, PRIORITY_TOPICS, type Topic } from './navPrefs';

/** Bump to show the set-up screen again to everyone (new choices to make). */
export const ONBOARDING_VERSION = 2;

type State = {
  tabs: NavId[];
  topics: Topic[];
  /** The set-up version the person last went through; 0 = never. */
  seen: number;
  /** Stock as cards (default) or as the simple list, and the list's sort. */
  stockList: boolean;
  stockSort: StockSort;
  setStockList: (on: boolean) => void;
  setStockSort: (sort: StockSort) => void;
  setTabs: (tabs: NavId[]) => void;
  setTopics: (topics: Topic[]) => void;
  finish: () => void;
};

export const useNavPrefs = create<State>()(
  persist(
    (set) => ({
      // Existing people keep today's bar until they change it.
      tabs: DEFAULT_TABS,
      topics: [],
      seen: 0,
      stockList: false,
      stockSort: 'urgency',
      setStockList: (stockList) => set({ stockList }),
      setStockSort: (stockSort) => set({ stockSort }),
      setTabs: (tabs) => set({ tabs: cleanTabs(tabs) }),
      setTopics: (topics) => set({ topics: topics.filter((t, i) => (PRIORITY_TOPICS as readonly string[]).includes(t) && topics.indexOf(t) === i) }),
      finish: () => set({ seen: ONBOARDING_VERSION }),
    }),
    {
      name: 'remeed-nav-prefs',
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (s) => ({ tabs: s.tabs, topics: s.topics, seen: s.seen, stockList: s.stockList, stockSort: s.stockSort }),
      merge: (saved, cur) => {
        const p = (saved ?? {}) as Partial<State>;
        return {
          ...cur,
          tabs: cleanTabs((p.tabs ?? []).filter(isNavId)),
          topics: Array.isArray(p.topics) ? p.topics.filter((t): t is Topic => (PRIORITY_TOPICS as readonly string[]).includes(t)) : [],
          seen: typeof p.seen === 'number' ? p.seen : 0,
          stockList: p.stockList === true,
          stockSort: isStockSort(p.stockSort) ? p.stockSort : 'urgency',
        };
      },
    },
  ),
);

/** True once the saved choices are read (the set-up screen waits for it). */
export function useNavPrefsReady() {
  const [ready, setReady] = useState(() => useNavPrefs.persist.hasHydrated());
  useEffect(() => {
    if (useNavPrefs.persist.hasHydrated()) return setReady(true);
    return useNavPrefs.persist.onFinishHydration(() => setReady(true));
  }, []);
  return ready;
}
