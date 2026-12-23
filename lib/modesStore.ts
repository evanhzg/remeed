import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { dayOf } from './itemTypes';
import { cleanModes, fitModes, MAX_CHECKS, MAX_PAST, type Modes, type PastSick, type Sick, type SickCheck, type Trip } from './modes';

const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

type State = {
  /** Null until a first trip or sick day: nothing to sync before that. */
  modes: Modes | null;
  /** Starts a sick day, or changes the one under way: its checks stay. */
  setSick: (sick: Pick<Sick, 'since' | 'every'>) => void;
  /** Ends the sick day, which joins `past`; returns how to take that back, or null when none was on. */
  stopSick: () => (() => boolean) | null;
  addCheck: (check: Omit<SickCheck, 'id'>) => string | null;
  removeCheck: (id: string) => void;
  /** Puts a deleted check back, in the sick day under way. */
  restoreCheck: (check: SickCheck) => void;
  setPlan: (plan: string) => void;
  saveTrip: (t: Omit<Trip, 'id'> & { id?: string }) => string;
  removeTrip: (id: string) => void;
};

/** Sick days and trips: synced as settings/modes (lib/sync.ts). */
export const useModes = create<State>()(
  persist(
    (set, get) => ({
      modes: null,
      setSick: (sick) => {
        const m = get().modes ?? { trips: [] };
        set({ modes: fitModes({ ...m, sick: { ...m.sick, ...sick } }) });
      },
      stopSick: () => {
        const before = get().modes;
        if (!before?.sick) return null;
        const { sick, ...rest } = before;
        const today = dayOf(Date.now());
        // Started by mistake, or nothing noted the same day: nothing to keep.
        const empty = !sick.checks?.length && today <= sick.since;
        const ended: PastSick = { from: sick.since, to: today > sick.since ? today : sick.since, every: sick.every, checks: sick.checks ?? [] };
        set({ modes: empty ? rest : fitModes({ ...rest, past: [...(rest.past ?? []), ended].slice(-MAX_PAST) }) });
        return () => {
          const m = get().modes ?? { trips: [] };
          // Another one was started since: it stays.
          if (m.sick) return false;
          const { past: _past, ...others } = m;
          set({ modes: fitModes({ ...others, sick, ...(before.past ? { past: before.past } : {}) }) });
          return true;
        };
      },
      addCheck: (check) => {
        const m = get().modes;
        if (!m?.sick) return null;
        const id = uid();
        get().restoreCheck({ ...check, id });
        return id;
      },
      removeCheck: (id) => {
        const m = get().modes;
        if (!m?.sick) return;
        set({ modes: { ...m, sick: { ...m.sick, checks: (m.sick.checks ?? []).filter((c) => c.id !== id) } } });
      },
      restoreCheck: (check) => {
        const m = get().modes;
        if (!m?.sick) return;
        const checks = [...(m.sick.checks ?? []).filter((c) => c.id !== check.id), check].sort((a, b) => a.at - b.at).slice(-MAX_CHECKS);
        set({ modes: fitModes({ ...m, sick: { ...m.sick, checks } }) });
      },
      setPlan: (plan) => {
        const { plan: _old, ...rest } = get().modes ?? { trips: [] };
        set({ modes: fitModes({ ...rest, ...(plan.trim() ? { plan: plan.trim().slice(0, 2000) } : {}) }) });
      },
      saveTrip: ({ id = uid(), ...t }) => {
        const m = get().modes ?? { trips: [] };
        const next = { ...t, id };
        set({ modes: fitModes({ ...m, trips: m.trips.some((x) => x.id === id) ? m.trips.map((x) => (x.id === id ? next : x)) : [...m.trips, next] }) });
        return id;
      },
      removeTrip: (id) => {
        const m = get().modes ?? { trips: [] };
        set({ modes: { ...m, trips: m.trips.filter((x) => x.id !== id) } });
      },
    }),
    {
      name: 'remeed-modes',
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (s) => ({ modes: s.modes }),
      merge: (saved, cur) => ({ ...cur, modes: cleanModes((saved as { modes?: unknown } | undefined)?.modes) }),
    },
  ),
);
