// What the calendar remembers on this device: the view, and that moving an event is known.

import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

export const CALENDAR_VIEWS = ['month', 'week', 'list'] as const;
export type CalendarView = (typeof CALENDAR_VIEWS)[number];

type State = {
  view: CalendarView;
  /** Someone has moved an event once: the hint about it has done its job. */
  moved: boolean;
  setView: (view: CalendarView) => void;
  setMoved: () => void;
};

export const useCalendarPrefs = create<State>()(
  persist(
    (set) => ({
      view: 'month',
      moved: false,
      setView: (view) => set({ view }),
      setMoved: () => set({ moved: true }),
    }),
    {
      name: 'remeed-calendar',
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (s) => ({ view: s.view, moved: s.moved }),
      merge: (saved, cur) => {
        const p = (saved ?? {}) as Partial<State>;
        return { ...cur, view: CALENDAR_VIEWS.find((v) => v === p.view) ?? 'month', moved: p.moved === true };
      },
    },
  ),
);
