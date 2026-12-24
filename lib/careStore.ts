import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useMemo, useState } from 'react';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { type Care, type Check, cleanCare, type ConditionId, dayOf, EMPTY_CARE, isCheck, type Plan, type TestResult, type Track, withConditions } from './care';
import { useCgm } from './cgmStore';
import { byAt } from './diabetes';
import { useDiabetes } from './diabetesStore';
import { CHECK_IN } from './reminders';
import { useReminders } from './remindersStore';

const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

type State = {
  /** Null until the person says what they follow. */
  care: Care | null;
  /** Check-ins and questionnaires, newest first. Private: no circle member ever sees them. */
  tracks: Track[];
  setConditions: (ids: ConditionId[]) => void;
  setMeasures: (ids: string[]) => void;
  setOther: (name: string) => void;
  /** Adds a measure of their own and follows it. */
  addCustom: (c: { name: string; kind: 'level' | 'number'; unit?: string }) => void;
  /** Forgets it; what was noted stays in the check-ins. */
  removeCustom: (id: string) => void;
  setPlan: (plan: Plan) => void;
  addCheck: (c: Omit<Check, 'id' | 'kind'>) => void;
  editCheck: (id: string, patch: Pick<Check, 'at' | 'values' | 'note'>) => void;
  addTest: (t: Omit<TestResult, 'id'>) => void;
  remove: (id: string) => void;
};

const newest = (list: Track[]) => [...list].sort((a, b) => byAt(b, a));

export const useCare = create<State>()(
  persist(
    (set, get) => {
      const patch = (p: Partial<Care>) => set({ care: { ...(get().care ?? EMPTY_CARE), ...p } });
      return {
        care: null,
        tracks: [],
        setConditions: (ids) => set({ care: withConditions(get().care, ids) }),
        setMeasures: (measures) => patch({ measures }),
        setOther: (other) => patch({ other: other || undefined }),
        addCustom: (c) => {
          const care = get().care ?? EMPTY_CARE;
          const id = `c_${uid()}`;
          patch({ custom: [...care.custom, { ...c, id }], measures: [...care.measures, id] });
        },
        removeCustom: (id) => {
          const care = get().care ?? EMPTY_CARE;
          patch({ custom: care.custom.filter((x) => x.id !== id), measures: care.measures.filter((x) => x !== id) });
        },
        setPlan: (plan) => patch({ plan }),
        addCheck: (c) => {
          set({ tracks: newest([{ ...c, id: uid(), kind: 'check' }, ...get().tracks]) });
          if (dayOf(c.at) !== dayOf(Date.now())) return;
          // The evening reminder has nothing left to ask today.
          const { reminders, update } = useReminders.getState();
          for (const r of reminders) if (r.preset === CHECK_IN) update(r.id, { lastDone: c.at });
        },
        editCheck: (id, p) => set({ tracks: newest(get().tracks.map((t) => (t.id === id && isCheck(t) ? { ...t, ...p } : t))) }),
        addTest: (t) => set({ tracks: newest([{ ...t, id: uid() }, ...get().tracks]) }),
        remove: (id) => set({ tracks: get().tracks.filter((t) => t.id !== id) }),
      };
    },
    {
      name: 'remeed-care',
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (s) => ({ care: s.care, tracks: s.tracks }),
      merge: (saved, cur) => {
        const p = (saved ?? {}) as Partial<State>;
        return { ...cur, care: cleanCare(p.care), tracks: Array.isArray(p.tracks) ? p.tracks : [] };
      },
    },
  ),
);

export function useCareReady() {
  const [ready, setReady] = useState(() => useCare.persist.hasHydrated());
  useEffect(() => {
    const off = useCare.persist.onFinishHydration(() => setReady(true));
    if (useCare.persist.hasHydrated()) setReady(true);
    return off;
  }, []);
  return ready;
}

export function useChecks(): Check[] {
  const tracks = useCare((s) => s.tracks);
  return useMemo(() => tracks.filter(isCheck), [tracks]);
}

/** Show the diabetes side of the app? What the person said; before they say anything, whether they already use it. */
export function useHasDiabetes(): boolean {
  const said = useCare((s) => (s.care ? s.care.conditions.includes('diabetes') : null));
  const logged = useDiabetes((s) => s.entries.length > 0);
  const sensor = useCgm((s) => !!s.status);
  return said ?? (logged || sensor);
}
/** The same, outside React. */
export function hasDiabetes(): boolean {
  const { care } = useCare.getState();
  return care ? care.conditions.includes('diabetes') : useDiabetes.getState().entries.length > 0 || !!useCgm.getState().status;
}
