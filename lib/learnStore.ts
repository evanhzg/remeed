import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { cleanLearn, decline, type Habit, type LearnPrefs } from './reminderLearn';

type State = {
  /** Null until a first "Non merci": nothing to sync before that. */
  prefs: LearnPrefs | null;
  /** "Non merci" to moving this reminder to the habit's time; remembered with the reminder's time then. */
  decline: (id: string, habit: Pick<Habit, 'time'>, from: string) => void;
};

/** What was declined, per reminder: synced as settings/learn (lib/sync.ts). */
export const useLearnStore = create<State>()(
  persist(
    (set, get) => ({
      prefs: null,
      decline: (id, habit, from) => set({ prefs: decline(get().prefs, id, habit, from) }),
    }),
    {
      name: 'remeed-learn',
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (s) => ({ prefs: s.prefs }),
      merge: (saved, cur) => ({ ...cur, prefs: cleanLearn((saved as Partial<State> | undefined)?.prefs) }),
    },
  ),
);
