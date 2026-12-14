import AsyncStorage from '@react-native-async-storage/async-storage';
import { useMemo } from 'react';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { useDiabetes } from './diabetesStore';
import { isFr } from './i18n';
import { type Preset, type Reminder, resolveAll } from './reminders';
import { useStore } from './store';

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
        set({ reminders: [...get().reminders, { ...r, id }] });
        return id;
      },
      addPreset: ({ title, ...p }) => get().add({ ...p, title: isFr ? title.fr : title.en, enabled: true }),
      update: (id, patch) => set({ reminders: get().reminders.map((r) => (r.id === id ? { ...r, ...patch } : r)) }),
      remove: (id) => set({ reminders: get().reminders.filter((r) => r.id !== id) }),
      dismiss: (preset) => set({ dismissed: [...new Set([...get().dismissed, preset])] }),
    }),
    { name: 'remeed-reminders', storage: createJSONStorage(() => AsyncStorage) },
  ),
);

/** Enabled reminders resolved against the stock and the diabetes log, most urgent first. */
export function useResolvedReminders(now?: number) {
  const reminders = useReminders((s) => s.reminders);
  const items = useStore((s) => s.items);
  const entries = useDiabetes((s) => s.entries);
  // Drop links to deleted stock items.
  return useMemo(
    () => resolveAll(reminders.filter((r) => r.kind !== 'change' || items.some((i) => i.id === r.itemId)), { now, items, entries }),
    [reminders, items, entries, now],
  );
}
