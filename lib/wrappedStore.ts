import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useMemo, useState } from 'react';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { getActor } from './actor';
import { useCare } from './careStore';
import { useCgm } from './cgmStore';
import { useDays } from './daysStore';
import { useDiabetes } from './diabetesStore';
import { useGoals } from './goalsStore';
import { useLists } from './listsStore';
import { useMeeds } from './meedsStore';
import { useReminders } from './remindersStore';
import { useStore } from './store';
import type { Input } from './wrapped';

// The look back stores one thing only, on this device and never sent: which
// cards were put away. Everything it shows is worked out from the other stores.

/** Old cards can't come back: only the latest are kept. */
const KEEP = 24;

export const useWrappedCard = create<{ put: string[]; putAway: (keys: string[]) => void }>()(
  persist(
    (set, get) => ({
      put: [],
      putAway: (keys) => set({ put: [...new Set([...get().put, ...keys])].slice(-KEEP) }),
    }),
    { name: 'remeed-wrapped', storage: createJSONStorage(() => AsyncStorage) },
  ),
);

const SOURCES = [useReminders, useStore, useDiabetes, useGoals, useLists, useCare, useDays, useMeeds, useCgm, useWrappedCard] as const;
const loaded = () => SOURCES.every((s) => s.persist.hasHydrated());

/** False until every saved store is read: nothing is counted from half of them. */
function useLoaded() {
  const [ready, setReady] = useState(loaded);
  useEffect(() => {
    const check = () => {
      if (loaded()) setReady(true);
    };
    const offs = SOURCES.map((s) => s.persist.onFinishHydration(check));
    check();
    return () => offs.forEach((off) => off());
  }, []);
  return ready;
}

/** What the look back is worked out from; null while loading, or when it isn't wanted (`now` null). */
export function useWrappedInput(now: number | null): Input | null {
  const ready = useLoaded();
  const entries = useDiabetes((s) => s.entries);
  const tracks = useCare((s) => s.tracks);
  const reminders = useReminders((s) => s.reminders);
  const moves = useStore((s) => s.moves);
  const meeds = useMeeds((s) => s.meeds);
  const goals = useGoals((s) => s.goals);
  const steps = useGoals((s) => s.steps);
  const lists = useLists((s) => s.lists);
  const listEntries = useLists((s) => s.entries);
  const days = useDays((s) => s.days);
  return useMemo(
    () => (ready && now !== null ? { now, entries, tracks, reminders, moves, meeds, goals, steps, lists, listEntries, closed: days?.closed ?? [], actor: getActor() } : null),
    [ready, now, entries, tracks, reminders, moves, meeds, goals, steps, lists, listEntries, days],
  );
}
