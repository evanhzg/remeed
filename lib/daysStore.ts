import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { cleanDayPush, type DayPush } from './dayPush';
import { cleanDays, closeDay, type Days, dosesToday, reopenDay, tallyOf, withDoses } from './days';
import { dayKey } from './diabetes';
import { useDiabetes } from './diabetesStore';
import { resolveAll } from './reminders';
import { useReminders } from './remindersStore';
import { useStore } from './store';

type State = {
  /** Closed days and dose counts, synced as settings/days. Null until there is something. */
  days: Days | null;
  /** The evening and weekly pushes, synced as settings/day-push. Null until something is chosen. */
  push: DayPush | null;
  /** This device only: the Sunday of the week whose review was opened, so its card on Today goes. */
  seenWeek: string | null;
  close: (day: string) => void;
  reopen: (day: string) => void;
  setPush: (p: DayPush) => void;
  seeWeek: (sunday: string) => void;
};

export const useDays = create<State>()(
  persist(
    (set, get) => ({
      days: null,
      push: null,
      seenWeek: null,
      close: (day) => set({ days: closeDay(get().days, day) }),
      reopen: (day) => set({ days: reopenDay(get().days, day) }),
      setPush: (push) => set({ push }),
      seeWeek: (seenWeek) => set({ seenWeek }),
    }),
    {
      name: 'remeed-days',
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (s) => ({ days: s.days, push: s.push, seenWeek: s.seenWeek }),
      merge: (saved, cur) => {
        const p = (saved ?? {}) as Partial<State>;
        return { ...cur, days: cleanDays(p.days), push: cleanDayPush(p.push), seenWeek: typeof p.seenWeek === 'string' ? p.seenWeek : null };
      },
    },
  ),
);

/** Writes today's dose count into the record, so the weekly review can look back. */
function tally() {
  if (![useDays, useReminders, useStore, useDiabetes].every((s) => s.persist.hasHydrated())) return;
  const now = Date.now();
  const { items } = useStore.getState();
  const { entries } = useDiabetes.getState();
  const reminders = useReminders.getState().reminders.filter((r) => r.kind !== 'change' || items.some((i) => i.id === r.itemId));
  const count = tallyOf(dosesToday(resolveAll(reminders, { now, items, entries }), now, entries));
  const cur = useDays.getState().days;
  const next = withDoses(cur, dayKey(new Date(now)), count);
  if (next !== cur && (cur || count.planned)) useDays.setState({ days: next });
}

/** Keeps today's dose count up to date while the app runs. Returns a stop function. */
export function startDayTally(): () => void {
  const offs = [useReminders, useStore, useDiabetes].map((s) => s.subscribe(tally));
  offs.push(...[useDays, useReminders, useStore, useDiabetes].map((s) => s.persist.onFinishHydration(tally)));
  // A new day starts without anything changing.
  const every = setInterval(tally, 5 * 60_000);
  const onFocus = () => {
    if (document.visibilityState === 'visible') tally();
  };
  if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onFocus);
  tally();
  return () => {
    offs.forEach((f) => f());
    clearInterval(every);
    if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onFocus);
  };
}
