// Workout routines: a list of kind 'workout' whose entries are exercises,
// grouped in blocks (warm-up, strength…). Pure: what a routine asks for, the
// running session, and what is kept of a finished one.

import { type Chapter, chapterList } from './goals';
import type { List, ListItem } from './lists';
import { normalize } from './lists';
import { sectionsOf } from './outline';

export const MEASURES = ['reps', 'time', 'distance'] as const;
export type Measure = (typeof MEASURES)[number];

/** What an exercise asks for. */
export type Exercise = {
  measure: Measure;
  sets: number;
  /** Per set. */
  reps?: number;
  /** 0 or nothing = body weight. */
  kg?: number;
  sec?: number;
  km?: number;
  /** Rest after each set, in seconds. */
  rest: number;
  /** Each side in turn: the reps or the time are for one side. */
  sides?: boolean;
};

/** What was really done in one set. */
export type SetDone = { reps?: number; kg?: number; sec?: number; km?: number };

export const FEELINGS = [1, 2, 3, 4, 5] as const;

/** A finished workout, kept as its own record (so two devices never overwrite each other's). */
export type Session = {
  startedAt: number;
  endedAt: number;
  planned: number;
  exercises: { itemId: string; name: string; sets: SetDone[] }[];
  /** 1 (very easy) to 5 (very hard). */
  feeling?: number;
  note?: string;
};

export const DEFAULT_EXERCISE: Exercise = { measure: 'reps', sets: 3, reps: 10, rest: 60 };
/** An entry added elsewhere (an older app, the circle) has no details yet. */
export const exerciseOf = (e: Pick<ListItem, 'ex'>): Exercise => e.ex ?? DEFAULT_EXERCISE;

/** The fields a measure needs, with a starting value for the missing ones; the others dropped. */
export function withMeasure(x: Exercise, measure: Measure): Exercise {
  const { sets, rest, sides } = x;
  const base = { measure, sets, rest, ...(sides ? { sides } : {}) };
  if (measure === 'reps') return { ...base, reps: x.reps ?? 10, ...(x.kg ? { kg: x.kg } : {}) };
  if (measure === 'time') return { ...base, sec: x.sec ?? 30, ...(x.kg ? { kg: x.kg } : {}) };
  return { measure, sets, rest, km: x.km ?? 1 };
}

/* ---------- A routine ---------- */

export type Block = { name: string; rounds: number; exercises: ListItem[] };

type Ordered = { id: string; order?: number; createdAt: number };
const byOrder = (a: Ordered, b: Ordered) => (a.order ?? a.createdAt) - (b.order ?? b.createdAt) || a.createdAt - b.createdAt || a.id.localeCompare(b.id);

/** A routine's exercises, in order (its past sessions are entries too: left out). */
export const exercisesOf = (entries: ListItem[], listId: string): ListItem[] => entries.filter((e) => e.listId === listId && !e.session).sort(byOrder);

/** The chapter helpers work on anything with a chapter and an order. */
const asSteps = (items: ListItem[]) => items as unknown as Parameters<typeof chapterList>[1];
export const blockList = (chapters: Chapter[] | undefined, items: ListItem[]): Chapter[] => chapterList(chapters, asSteps(items));

/** The blocks in order; exercises outside any block come last, under ''. */
export function blocksOf(chapters: Chapter[] | undefined, items: ListItem[]): Block[] {
  const list = blockList(chapters, items);
  const byId = new Map(items.map((i) => [i.id, i]));
  return sectionsOf(items, list.map((c) => c.name)).map((s) => ({
    name: s.key,
    rounds: list.find((c) => c.name === s.key)?.rounds ?? 1,
    exercises: s.ids.map((id) => byId.get(id)!),
  }));
}

/* ---------- Plan: the routine unrolled into sets ---------- */

export type PlanSet = Omit<Exercise, 'sets'> & {
  itemId: string;
  name: string;
  note?: string;
  block: string;
  round: number;
  rounds: number;
  set: number;
  sets: number;
};

/** Every set in the order it is done: block by block, each block `rounds` times, each exercise `sets` times. */
export function buildPlan(blocks: Block[]): PlanSet[] {
  const out: PlanSet[] = [];
  for (const b of blocks) {
    for (let round = 1; round <= b.rounds; round++) {
      for (const e of b.exercises) {
        const { sets, ...x } = exerciseOf(e);
        for (let set = 1; set <= sets; set++) out.push({ ...x, itemId: e.id, name: e.text, note: e.note, block: b.name, round, rounds: b.rounds, set, sets });
      }
    }
  }
  return out;
}

/** Seconds one set takes, roughly: 3 s a rep, 7 min a kilometre. */
function workSec(p: Pick<Exercise, 'measure' | 'reps' | 'sec' | 'km' | 'sides'>): number {
  const one = p.measure === 'reps' ? (p.reps ?? 0) * 3 : p.measure === 'time' ? (p.sec ?? 0) : (p.km ?? 0) * 420;
  return p.sides ? one * 2 : one;
}

/** How long the routine takes, in seconds: the work, the rests between, 15 s to change exercise. */
export function estimateSec(plan: PlanSet[]): number {
  return plan.reduce((sum, p, i) => {
    const next = plan[i + 1];
    return sum + workSec(p) + (next ? p.rest : 0) + (next && next.itemId !== p.itemId ? 15 : 0);
  }, 0);
}

/* ---------- Running ---------- */

/** A session under way. Kept on the device, so closing the app loses nothing. */
export type Run = {
  listId: string;
  name: string;
  startedAt: number;
  plan: PlanSet[];
  /** The set to do, or just done while resting; plan.length = all done. */
  at: number;
  /** By position in the plan: what was done; null = passed. */
  done: (SetDone | null)[];
  /** Resting until then (epoch ms). */
  restUntil?: number;
  /** A timed set under way: until then, or what is left when paused. */
  workUntil?: number;
  workLeft?: number;
  /** When it ended, by the last set or by choice: the summary shows until it is saved. */
  overAt?: number;
};

export const startRun = (list: Pick<List, 'id' | 'name'>, plan: PlanSet[], now: number): Run => ({ listId: list.id, name: list.name, startedAt: now, plan, at: 0, done: [] });

const stopClock = { restUntil: undefined, workUntil: undefined, workLeft: undefined, overAt: undefined };

/** Nothing left to do: ended by choice, or every set behind. */
export const runOver = (r: Run) => r.overAt !== undefined || r.at >= r.plan.length;
export const finishRun = (r: Run, now: number): Run => ({ ...r, ...stopClock, overAt: now });

/** What a set records when nothing is changed: what was planned (each side counted). */
export function plannedSet(p: PlanSet): SetDone {
  if (p.measure === 'reps') return { reps: p.reps, ...(p.kg ? { kg: p.kg } : {}) };
  if (p.measure === 'time') return { sec: p.sec, ...(p.kg ? { kg: p.kg } : {}) };
  return { km: p.km };
}

/** A timed set takes both sides in turn. */
export const clockSec = (p: Pick<PlanSet, 'sec' | 'sides'>) => (p.sec ?? 0) * (p.sides ? 2 : 1);

/** Records the current set, moves on, and starts the rest (none after the last set). A changed weight carries to the next sets of the exercise. */
export function completeSet(r: Run, result: SetDone, now: number): Run {
  const p = r.plan[r.at];
  if (!p) return r;
  const done = [...r.done];
  done[r.at] = result;
  const at = r.at + 1;
  const heavier = p.measure !== 'distance' && result.kg !== p.kg;
  const plan = heavier ? r.plan.map((x, i) => (i > r.at && x.itemId === p.itemId ? { ...x, kg: result.kg } : x)) : r.plan;
  return { ...r, ...stopClock, plan, done, at, restUntil: at < plan.length && p.rest > 0 ? now + p.rest * 1000 : undefined };
}

/** Passes what is left of this exercise (in this round). */
export function skipExercise(r: Run): Run {
  const p = r.plan[r.at];
  if (!p) return r;
  const done = [...r.done];
  let at = r.at;
  while (at < r.plan.length && r.plan[at].itemId === p.itemId && r.plan[at].round === p.round) done[at++] = null;
  return { ...r, ...stopClock, done, at };
}

/** Back to the set before, to do or correct it again. */
export const backSet = (r: Run): Run => (r.at === 0 ? r : { ...r, ...stopClock, at: r.at - 1, done: r.done.slice(0, r.at - 1) });

export const endRest = (r: Run): Run => ({ ...r, restUntil: undefined });
export const addRest = (r: Run, sec: number, now: number): Run => (r.restUntil ? { ...r, restUntil: Math.max(now, r.restUntil + sec * 1000) } : r);

export const startWork = (r: Run, now: number): Run => {
  const p = r.plan[r.at];
  return p ? { ...r, workUntil: now + (r.workLeft ?? clockSec(p)) * 1000, workLeft: undefined } : r;
};
export const pauseWork = (r: Run, now: number): Run => (r.workUntil ? { ...r, workLeft: Math.max(1, Math.ceil((r.workUntil - now) / 1000)), workUntil: undefined } : r);

/** Seconds to go before `until`, rounded up. */
export const secLeft = (until: number | undefined, now: number) => (until ? Math.max(0, Math.ceil((until - now) / 1000)) : 0);

/* ---------- Finished ---------- */

export function toSession(r: Run, now: number): Session {
  const exercises: Session['exercises'] = [];
  r.plan.forEach((p, i) => {
    const got = r.done[i];
    if (!got) return;
    const there = exercises.find((x) => x.itemId === p.itemId);
    const set = Object.fromEntries(Object.entries(got).filter(([, v]) => v !== undefined)) as SetDone;
    if (there) there.sets.push(set);
    else exercises.push({ itemId: p.itemId, name: p.name, sets: [set] });
  });
  return { startedAt: r.startedAt, endedAt: Math.max(now, r.startedAt), planned: r.plan.length, exercises };
}

export type Totals = { sec: number; sets: number; reps: number; kg: number; km: number };

export function totalsOf(s: Session): Totals {
  const t: Totals = { sec: Math.round((s.endedAt - s.startedAt) / 1000), sets: 0, reps: 0, kg: 0, km: 0 };
  for (const x of s.exercises) {
    for (const set of x.sets) {
      t.sets += 1;
      t.reps += set.reps ?? 0;
      t.kg += (set.reps ?? 0) * (set.kg ?? 0);
      t.km += set.km ?? 0;
    }
  }
  return { ...t, kg: Math.round(t.kg), km: Math.round(t.km * 100) / 100 };
}

/** A routine's finished sessions, latest first. */
export const sessionsOf = (entries: ListItem[], listId?: string): (ListItem & { session: Session })[] =>
  entries
    .filter((e): e is ListItem & { session: Session } => !!e.session && (!listId || e.listId === listId))
    .sort((a, b) => b.session.startedAt - a.session.startedAt);

const sameExercise = (x: { itemId: string; name: string }, e: { id: string; text: string }) => x.itemId === e.id || normalize(x.name) === normalize(e.text);

/** The sets of the latest session where this exercise (or one of the same name, in any routine) was done. */
export function lastSets(sessions: Session[], e: { id: string; text: string }): SetDone[] | undefined {
  for (const s of [...sessions].sort((a, b) => b.startedAt - a.startedAt)) {
    const found = s.exercises.find((x) => x.itemId === e.id) ?? s.exercises.find((x) => sameExercise(x, e));
    if (found?.sets.length) return found.sets;
  }
  return undefined;
}

/** The weights to start from next time: the last one used, where it differs from the routine. */
export function newWeights(s: Session, items: ListItem[]): { id: string; ex: Exercise }[] {
  return items.flatMap((e) => {
    const ex = exerciseOf(e);
    const sets = s.exercises.find((x) => x.itemId === e.id)?.sets;
    if (!sets?.length || ex.measure === 'distance') return [];
    const kg = sets[sets.length - 1].kg || undefined;
    return kg === (ex.kg || undefined) ? [] : [{ id: e.id, ex: { ...ex, kg } }];
  });
}

/** Names of the exercises lifted heavier than ever before. The first time is not a record. */
export function records(s: Session, before: Session[]): { name: string; kg: number }[] {
  const top = (x: { sets: SetDone[] }) => Math.max(0, ...x.sets.map((y) => y.kg ?? 0));
  return s.exercises.flatMap((x) => {
    const earlier = before.flatMap((b) => b.exercises.filter((y) => sameExercise(y, { id: x.itemId, text: x.name })));
    const kg = top(x);
    return earlier.length && kg > 0 && kg > Math.max(...earlier.map(top)) ? [{ name: x.name, kg }] : [];
  });
}

/* ---------- Days ---------- */

const dayOf = (ms: number) => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
};

/** Planned for today (0 = Sunday) and not done yet. */
export function dueToday(list: Pick<List, 'id' | 'kind' | 'days'>, entries: ListItem[], now: number): boolean {
  if (list.kind !== 'workout' || !list.days?.includes(new Date(now).getDay())) return false;
  return !sessionsOf(entries, list.id).some((e) => dayOf(e.session.startedAt) === dayOf(now));
}

/** Sessions since Monday 0:00. */
export function thisWeek(sessions: Session[], now: number): number {
  const d = new Date(now);
  const monday = new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7)).getTime();
  return sessions.filter((s) => s.startedAt >= monday).length;
}
