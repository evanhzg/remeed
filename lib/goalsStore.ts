import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import {
  type Accent, type Chapter, chapterList, cleanChapter, copyStep, type Goal, isStepDone, localDay, moveChapter as moveChapterIn, postponePatch, type PostponeChoice,
  removeChapter, renameChapter, saveChapter as saveChapterIn, type Step, stepsOf, withDone,
} from './goals';
import { getActor } from './actor';
import { attribute } from './attribution';
import { moveOrder, nextOrder } from './lists';
import { copyName, placesOf, type Section } from './outline';

const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

export type GoalPatch = Partial<Pick<Goal, 'title' | 'note' | 'accent' | 'icon' | 'priority' | 'target' | 'shared' | 'groupBy' | 'chapters'>>;
export type StepFields = Partial<Omit<Step, 'id' | 'goalId' | 'createdAt' | 'updatedAt' | 'order' | 'doneAt'>>;

type State = {
  goals: Goal[];
  steps: Step[];
  addGoal: (title: string, accent: Accent, extra?: GoalPatch) => string;
  editGoal: (id: string, patch: GoalPatch) => void;
  archiveGoal: (id: string, archived: boolean) => void;
  removeGoal: (id: string) => void;
  addStep: (goalId: string, fields: StepFields & Pick<Step, 'title' | 'kind'>) => string;
  /** Any edit, including acting on the control: doneAt follows the progress. */
  editStep: (id: string, patch: StepFields) => void;
  toggle: (id: string) => void;
  setStop: (id: string, stop: number) => void;
  bump: (id: string, delta: number) => void;
  setValue: (id: string, value: number) => void;
  postpone: (id: string, choice: PostponeChoice, picked?: string) => void;
  /** One place up or down among `within` (the steps shown together; the whole goal by default). */
  moveStep: (id: string, dir: -1 | 1, within?: Step[]) => void;
  /** The same step again, at zero: right after it ('here'), or at the end of each of these chapters ('' = no chapter). */
  duplicateStep: (id: string, to: 'here' | string[]) => void;
  /** The chapter and its steps again, at zero, right after it. Returns the new name. */
  duplicateChapter: (goalId: string, name: string) => string;
  /** The whole goal put in this order. `flat`: the chapters of the steps are left alone. */
  arrange: (goalId: string, sections: Section[], flat?: boolean) => void;
  /** Creates a chapter, or edits one: a new name renames it on its steps too. Returns the stored name ('' if refused). */
  saveChapter: (goalId: string, original: string | null, f: { name: string; due?: string }) => string;
  /** Its steps go to "no chapter". */
  deleteChapter: (goalId: string, name: string) => void;
  moveChapter: (goalId: string, name: string, dir: -1 | 1) => void;
  removeStep: (id: string) => void;
};

export const useGoals = create<State>()(
  persist(
    (set, get) => {
      const patchStep = (id: string, p: Partial<Step>) => {
        const now = Date.now();
        const actor = getActor();
        set({ steps: get().steps.map((s) => (s.id === id ? { ...s, ...withDone(s, { ...p, ...attribute(s, p, actor) }, now), updatedAt: now } : s)) });
      };
      const stepOf = (id: string) => get().steps.find((s) => s.id === id);
      return {
        goals: [],
        steps: [],
        addGoal: (title, accent, extra) => {
          const id = uid();
          const now = Date.now();
          const goal: Goal = { ...extra, id, title: title.trim(), accent, createdAt: now, updatedAt: now, order: nextOrder(get().goals) };
          set({ goals: [...get().goals, goal] });
          return id;
        },
        editGoal: (id, p) =>
          set({
            goals: get().goals.map((g) =>
              g.id === id ? { ...g, ...p, title: p.title?.trim() || g.title, updatedAt: Date.now() } : g,
            ),
          }),
        archiveGoal: (id, archived) =>
          set({
            goals: get().goals.map((g) =>
              g.id === id ? { ...g, archived: archived || undefined, archivedAt: archived ? Date.now() : undefined, updatedAt: Date.now() } : g,
            ),
          }),
        removeGoal: (id) => set({ goals: get().goals.filter((g) => g.id !== id), steps: get().steps.filter((s) => s.goalId !== id) }),
        addStep: (goalId, fields) => {
          const id = uid();
          const now = Date.now();
          const base: Step = { ...fields, id, goalId, title: fields.title.trim(), createdAt: now, updatedAt: now, order: nextOrder(stepsOf(get().steps, goalId)) };
          set({ steps: [...get().steps, isStepDone(base) ? { ...base, doneAt: now } : base] });
          return id;
        },
        editStep: (id, p) => patchStep(id, p),
        toggle: (id) => {
          const s = stepOf(id);
          if (s) patchStep(id, { done: !s.done });
        },
        setStop: (id, stop) => patchStep(id, { stop }),
        bump: (id, delta) => {
          const s = stepOf(id);
          if (s) patchStep(id, { value: Math.max(0, (s.value ?? 0) + delta) });
        },
        setValue: (id, value) => patchStep(id, { value: Math.max(0, value) }),
        postpone: (id, choice, picked) => {
          const s = stepOf(id);
          if (s) patchStep(id, postponePatch(s, choice, localDay(), picked));
        },
        moveStep: (id, dir, within) => {
          const s = stepOf(id);
          if (!s) return;
          const order = moveOrder(within ?? stepsOf(get().steps, s.goalId), id, dir);
          if (order !== undefined) patchStep(id, { order });
        },
        duplicateStep: (id, to) => {
          const s = stepOf(id);
          if (!s) return;
          const now = Date.now();
          const mine = stepsOf(get().steps, s.goalId);
          const at = (x: Step) => x.order ?? x.createdAt;
          const copy = (order: number, chapter: string | undefined): Step => ({ ...copyStep(s), id: uid(), goalId: s.goalId, createdAt: now, updatedAt: now, order, ...(chapter ? { chapter } : {}) });
          const next = mine[mine.findIndex((x) => x.id === id) + 1];
          const copies =
            to === 'here'
              ? [copy(next ? (at(s) + at(next)) / 2 : at(s) + 1, s.chapter)]
              : to.map((chapter, i) => copy(Math.max(...mine.map(at)) + 1 + i, chapter || undefined));
          set({ steps: [...get().steps, ...copies] });
        },
        duplicateChapter: (goalId, name) => {
          const goal = get().goals.find((g) => g.id === goalId);
          if (!goal) return '';
          const now = Date.now();
          const mine = stepsOf(get().steps, goalId);
          const list = chapterList(goal.chapters, mine);
          const i = list.findIndex((c) => c.name === name);
          if (i < 0) return '';
          const to = copyName(name, list.map((c) => c.name));
          const last = Math.max(0, ...mine.map((s) => s.order ?? s.createdAt));
          const copies = mine
            .filter((s) => s.chapter === name)
            .map((s, k): Step => ({ ...copyStep(s), id: uid(), goalId, chapter: to, createdAt: now, updatedAt: now, order: last + 1 + k }));
          const chapters: Chapter[] = [...list.slice(0, i + 1), { name: to }, ...list.slice(i + 1)].map((c, order) => ({ ...c, order }));
          set({ goals: get().goals.map((g) => (g.id === goalId ? { ...g, chapters, updatedAt: now } : g)), steps: [...get().steps, ...copies] });
          return to;
        },
        arrange: (goalId, sections, flat) => {
          const goal = get().goals.find((g) => g.id === goalId);
          if (!goal) return;
          const now = Date.now();
          const places = placesOf(sections);
          const steps = get().steps.map((s) => {
            const p = places.get(s.id);
            if (!p) return s;
            const chapter = flat ? s.chapter : p.chapter;
            return s.order === p.order && s.chapter === chapter ? s : { ...s, order: p.order, chapter, updatedAt: now };
          });
          const names = sections.map((x) => x.key).filter(Boolean);
          const chapters = flat ? goal.chapters : names.map((name, order) => ({ ...goal.chapters?.find((c) => c.name === name), name, order }));
          const same = JSON.stringify(chapters) === JSON.stringify(goal.chapters);
          set({ steps, goals: same ? get().goals : get().goals.map((g) => (g.id === goalId ? { ...g, chapters, updatedAt: now } : g)) });
        },
        saveChapter: (goalId, original, f) => {
          const goal = get().goals.find((g) => g.id === goalId);
          const name = cleanChapter(f.name);
          if (!goal || !name) return '';
          const now = Date.now();
          const steps = stepsOf(get().steps, goalId);
          let chapters = goal.chapters;
          let ids: string[] = [];
          if (original && original !== name) {
            const r = renameChapter(chapters, steps, original, name);
            chapters = r.chapters;
            ids = r.stepIds;
          }
          chapters = saveChapterIn(chapters, name, { due: f.due });
          set({
            goals: get().goals.map((g) => (g.id === goalId ? { ...g, chapters, updatedAt: now } : g)),
            steps: get().steps.map((s) => (ids.includes(s.id) ? { ...s, chapter: name, updatedAt: now } : s)),
          });
          return name;
        },
        deleteChapter: (goalId, name) => {
          const now = Date.now();
          set({
            goals: get().goals.map((g) => (g.id === goalId ? { ...g, chapters: removeChapter(g.chapters, name), updatedAt: now } : g)),
            steps: get().steps.map((s) => (s.goalId === goalId && s.chapter === name ? { ...s, chapter: undefined, updatedAt: now } : s)),
          });
        },
        moveChapter: (goalId, name, dir) => {
          const goal = get().goals.find((g) => g.id === goalId);
          if (!goal) return;
          const chapters = moveChapterIn(chapterList(goal.chapters, stepsOf(get().steps, goalId)), name, dir);
          set({ goals: get().goals.map((g) => (g.id === goalId ? { ...g, chapters, updatedAt: Date.now() } : g)) });
        },
        removeStep: (id) => set({ steps: get().steps.filter((s) => s.id !== id) }),
      };
    },
    {
      name: 'remeed-goals',
      version: 1,
      storage: createJSONStorage(() => AsyncStorage),
    },
  ),
);

/** False until the saved goals are loaded. */
export function useGoalsReady() {
  const [ready, setReady] = useState(() => useGoals.persist?.hasHydrated() ?? false);
  useEffect(() => {
    if (useGoals.persist.hasHydrated()) setReady(true);
    return useGoals.persist.onFinishHydration(() => setReady(true));
  }, []);
  return ready;
}
