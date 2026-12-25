import AsyncStorage from '@react-native-async-storage/async-storage';
import { useMemo } from 'react';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { useDiabetes } from './diabetesStore';
import { isFr } from './i18n';
import { linkIntakes } from './consume';
import { type Preset, type Reminder, resolveAll, withMissed } from './reminders';
import type { Item } from './predict';
import { useStore } from './store';
import { usePump } from './usePump';

async function savedItems() {
  try {
    const raw = JSON.parse((await AsyncStorage.getItem('remeed-v1')) ?? 'null') as { state?: { items?: Item[] } } | null;
    return raw?.state?.items ?? [];
  } catch {
    return [];
  }
}

const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

type State = {
  reminders: Reminder[];
  /** Suggestions the user hid ('basal', 'endo', 'change:<itemId>'…). */
  dismissed: string[];
  add: (r: Omit<Reminder, 'id'>) => string;
  addPreset: (p: Preset) => string;
  update: (id: string, patch: Partial<Reminder>) => void;
  remove: (id: string) => void;
  dismiss: (preset: string) => void;
};

export const useReminders = create<State>()(
  persist(
    (set, get) => ({
      reminders: [],
      dismissed: [],
      add: (r) => {
        const id = uid();
        set({ reminders: [...get().reminders, { since: new Date().toISOString(), ...r, id }] });
        return id;
      },
      addPreset: ({ title, only: _only, ...p }) => get().add({ ...p, title: isFr ? title.fr : title.en, enabled: true }),
      update: (id, patch) =>
        set({
          reminders: get().reminders.map((r) => {
            if (r.id !== id) return r;
            // Set to ring differently, or switched back on: what it says from now on has no past.
            const moved = (['time', 'everyDays', 'weekdays', 'everyMonths', 'nextDue'] as const).some((k) => k in patch && JSON.stringify(patch[k]) !== JSON.stringify(r[k])) || (patch.enabled === true && !r.enabled);
            return { ...r, ...(moved ? { since: new Date().toISOString() } : {}), ...patch };
          }),
        }),
      remove: (id) => set({ reminders: get().reminders.filter((r) => r.id !== id) }),
      dismiss: (preset) => set({ dismissed: [...new Set([...get().dismissed, preset])] }),
    }),
    {
      name: 'remeed-reminders',
      storage: createJSONStorage(() => AsyncStorage),
      // v1: intake reminders ('med:<itemId>:<HH:mm>') gain `itemId` and `uses`, from the item's details.
      // The items are read from their own saved copy, as their store may not be loaded yet.
      version: 1,
      migrate: async (persisted, from) => {
        const s = (persisted ?? { reminders: [], dismissed: [] }) as State;
        if (from >= 1) return s;
        return { ...s, reminders: linkIntakes(s.reminders ?? [], await savedItems()) };
      },
      // Reminders pulled from another phone, or made while the items were still loading.
      onRehydrateStorage: () => () => {
        const link = () => {
          const { reminders } = useReminders.getState();
          const linked = linkIntakes(reminders, useStore.getState().items);
          if (linked.some((r, i) => r !== reminders[i])) useReminders.setState({ reminders: linked });
        };
        if (useStore.persist.hasHydrated()) link();
        else useStore.persist.onFinishHydration(link);
      },
    },
  ),
);

/** Enabled reminders resolved against the stock and the diabetes log, most urgent first. */
export function useResolvedReminders(now?: number) {
  const reminders = useReminders((s) => s.reminders);
  const items = useStore((s) => s.items);
  const entries = useDiabetes((s) => s.entries);
  const pump = usePump();
  // Drop links to deleted stock items.
  return useMemo(
    () => {
      const ctx = { now, items, entries, pump };
      return withMissed(resolveAll(reminders.filter((r) => r.kind !== 'change' || items.some((i) => i.id === r.itemId)), ctx), ctx);
    },
    [reminders, items, entries, now, pump],
  );
}
