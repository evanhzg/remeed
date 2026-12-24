import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { type BolusSettings, DEFAULT_BOLUS } from './bolus';
import { dayKey, DEFAULT_SETTINGS, type Entry, movedDoseDay, type InsulinType, RECHECK_MINUTES, type Settings } from './diabetes';
import { isLow } from './medSafety';

const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

/** A long-acting dose keeps the day and clock it was logged on (lib/reminders.ts). `day` given: a late one, for that day. */
const stamped = <T extends Partial<Entry>>(e: T): T =>
  e.kind === 'insulin' && e.insulin === 'basal' && e.at ? { ...e, day: e.day ?? dayKey(e.at), off: new Date(e.at).getTimezoneOffset() } : e;

type State = {
  entries: Entry[];
  settings: Settings;
  /** Bolus calculator. Its own top-level key, so logs saved before it load with the default (off). */
  bolus: BolusSettings;
  lastInsulin: InsulinType;
  /** When to check again after a low (ISO), or null. */
  recheckAt: string | null;
  add: (list: Omit<Entry, 'id'>[]) => void;
  update: (id: string, patch: Partial<Entry>) => void;
  remove: (id: string) => void;
  setSettings: (patch: Partial<Settings>) => void;
  setBolus: (patch: Partial<BolusSettings>) => void;
  clearRecheck: () => void;
};

export const useDiabetes = create<State>()(
  persist(
    (set, get) => ({
      entries: [],
      settings: DEFAULT_SETTINGS,
      bolus: DEFAULT_BOLUS,
      lastInsulin: 'rapid',
      recheckAt: null,
      add: (list) => {
        const { entries, settings, lastInsulin, recheckAt } = get();
        const insulin = list.find((e) => e.kind === 'insulin')?.insulin;
        const glucose = list.find((e) => e.kind === 'glucose');
        let next = recheckAt;
        // A back-dated old reading neither starts nor ends a countdown.
        if (glucose && Date.now() - Date.parse(glucose.at) < RECHECK_MINUTES * 60_000) {
          next = isLow(glucose.value, settings)
              ? new Date(Date.parse(glucose.at) + RECHECK_MINUTES * 60_000).toISOString()
              : null;
        }
        set({
          entries: [...list.map((e) => ({ ...stamped(e), id: uid() })), ...entries],
          lastInsulin: insulin ?? lastInsulin,
          recheckAt: next,
        });
      },
      update: (id, patch) => {
        const entries = get().entries.map((e) => {
          if (e.id !== id) return e;
          const next = { ...e, ...patch };
          // Moved to another time: it is for the day of that time.
          return patch.at && patch.at !== e.at ? stamped({ ...next, day: movedDoseDay(e, patch.at) }) : next;
        });
        // A recent reading corrected to a low starts the countdown, as a new one does.
        const fixed = entries.find((e) => e.id === id);
        const due = fixed?.kind === 'glucose' ? Date.parse(fixed.at) + RECHECK_MINUTES * 60_000 : 0;
        const low = Date.now() < due && isLow(fixed!.value, get().settings);
        set({ entries, ...(low ? { recheckAt: new Date(due).toISOString() } : {}) });
      },
      remove: (id) => set({ entries: get().entries.filter((e) => e.id !== id) }),
      setSettings: (patch) => set({ settings: { ...get().settings, ...patch } }),
      setBolus: (patch) => set({ bolus: { ...get().bolus, ...patch } }),
      clearRecheck: () => set({ recheckAt: null }),
    }),
    { name: 'remeed-diabetes', storage: createJSONStorage(() => AsyncStorage) },
  ),
);

/** True once the saved log is loaded, so forms don't start from defaults. */
export function useDiabetesReady() {
  const [ready, setReady] = useState(() => useDiabetes.persist.hasHydrated());
  useEffect(() => {
    const off = useDiabetes.persist.onFinishHydration(() => setReady(true));
    if (useDiabetes.persist.hasHydrated()) setReady(true);
    return off;
  }, []);
  return ready;
}
