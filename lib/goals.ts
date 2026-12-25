// Goals and their steps: types and pure logic, unit-tested.
// A goal is one record, each step its own record (like lists and their
// entries), so two devices acting on different steps never overwrite each other.
// Dates the person picks (a step's due day, a goal's target) are calendar days,
// 'YYYY-MM-DD' in their own time zone: no hour, so no daylight-saving drift.

export const ACCENTS = ['blue', 'sage', 'clay', 'plum', 'ochre', 'teal'] as const;
export type Accent = (typeof ACCENTS)[number];

export const PRIORITIES = ['none', 'low', 'normal', 'high'] as const;
export type Priority = (typeof PRIORITIES)[number];

export type Goal = {
  id: string;
  title: string;
  note?: string;
  accent: Accent;
  /** Its drawn icon (lib/icons), shown in place of its colour dot. */
  icon?: string;
  priority?: Priority;
  /** Target day, 'YYYY-MM-DD'. */
  target?: string;
  archived?: boolean;
  archivedAt?: number;
  /** The circle members with the 'goals' scope see it (only the owner sets it). */
  shared?: boolean;
  /** How the steps are grouped on the goal's page; none saved = a plain list. */
  groupBy?: GroupMode;
  /** What the goal knows about its chapters, keyed by name (a chapter exists as soon as a step names it). */
  chapters?: Chapter[];
  createdAt: number;
  updatedAt: number;
  order?: number;
};

export const STEP_KINDS = ['check', 'slider', 'counter', 'number', 'timer'] as const;
export type StepKind = (typeof STEP_KINDS)[number];

export type Step = {
  id: string;
  goalId: string;
  title: string;
  note?: string;
  kind: StepKind;
  /** check */
  done?: boolean;
  /** slider: 2 to 10 named stops, and the index of the current one. */
  stops?: string[];
  stop?: number;
  /** counter and number: where it stands and where it goes. */
  value?: number;
  target?: number;
  /** number only: "km", "€"… */
  unit?: string;
  /** Who did what (see attribution.ts): ids of the acting users, 'me' when signed out. */
  doneBy?: string;
  stopBy?: string[];
  contrib?: Record<string, number>;
  /** timer: its length, then while running when it ends (epoch ms) or, paused, what is left. */
  durationSec?: number;
  endsAt?: number;
  leftSec?: number;
  /** Due day, 'YYYY-MM-DD'. */
  due?: string;
  priority?: Priority;
  /** Chapter (sub-group of the goal) the step sits in, free text; none = no chapter. */
  chapter?: string;
  /** A push at 9:00 on the due day. */
  remind?: boolean;
  /** How many times its due day was pushed back. */
  postponed?: number;
  /** When it reached 100 %. */
  doneAt?: number;
  createdAt: number;
  updatedAt: number;
  order?: number;
};

/* ---------- Progress ---------- */

export const MIN_STOPS = 2;
export const MAX_STOPS = 10;

/** A step's share of done, from 0 to 1. */
export function stepProgress(s: Step): number {
  switch (s.kind) {
    case 'check':
    case 'timer':
      // A timer counts 0 until it is done (finished or quick-ended), then 1.
      return s.done ? 1 : 0;
    case 'slider': {
      const n = s.stops?.length ?? 0;
      if (n < 2) return 0;
      return Math.min(Math.max(s.stop ?? 0, 0), n - 1) / (n - 1);
    }
    case 'counter':
    case 'number': {
      const target = s.target ?? 0;
      if (!(target > 0)) return 0;
      return Math.min(Math.max(s.value ?? 0, 0) / target, 1);
    }
    default:
      return 0;
  }
}

export const isStepDone = (s: Step) => stepProgress(s) >= 1;

/** The mean of its steps; 0 with none. */
export function goalProgress(steps: Step[]): number {
  if (!steps.length) return 0;
  return steps.reduce((sum, s) => sum + stepProgress(s), 0) / steps.length;
}

/**
 * The fields to write after acting on a step: the change itself, plus doneAt
 * set when it reaches 100 % and cleared when it drops below.
 */
export function withDone(step: Step, patch: Partial<Step>, now: number): Partial<Step> {
  const next = { ...step, ...patch };
  const done = isStepDone(next);
  if (done && !step.doneAt) return { ...patch, doneAt: now };
  if (!done && step.doneAt) return { ...patch, doneAt: undefined };
  return patch;
}

/**
 * The same step, to do again: its title, kind, target and look, at zero. The
 * date and its reminder stay with the original.
 */
export function copyStep(s: Step): Omit<Step, 'id' | 'goalId' | 'createdAt' | 'updatedAt' | 'order' | 'chapter'> {
  const { title, note, kind, stops, target, unit, durationSec, priority } = s;
  const fresh = kind === 'check' || kind === 'timer' ? { done: false } : kind === 'slider' ? { stop: 0 } : { value: 0 };
  const kept = { title, note, kind, stops, target, unit, durationSec, priority, ...fresh };
  for (const k of Object.keys(kept) as (keyof typeof kept)[]) if (kept[k] === undefined) delete kept[k];
  return kept;
}

/* ---------- Order ---------- */

type Ordered = { id: string; order?: number; createdAt: number };
const byOrder = (a: Ordered, b: Ordered) =>
  (a.order ?? a.createdAt) - (b.order ?? b.createdAt) || a.createdAt - b.createdAt || a.id.localeCompare(b.id);

const RANK: Record<Priority, number> = { high: 0, normal: 1, low: 2, none: 3 };
export const priorityRank = (p?: Priority) => RANK[p ?? 'none'] ?? 3;

/** Undated last. */
const byDay = (a?: string, b?: string) => (a === b ? 0 : !a ? 1 : !b ? -1 : a < b ? -1 : 1);

/** Goals: priority (high first), then target day (soonest first, none last), then manual order. */
export function sortGoals<T extends Ordered & Pick<Goal, 'priority' | 'target'>>(goals: T[]): T[] {
  return [...goals].sort((a, b) => priorityRank(a.priority) - priorityRank(b.priority) || byDay(a.target, b.target) || byOrder(a, b));
}

/** A goal's steps in the order the person gave them. */
export function stepsOf<T extends Ordered & { goalId: string }>(all: T[], goalId: string): T[] {
  return all.filter((s) => s.goalId === goalId).sort(byOrder);
}

/** Steps to do: due day (soonest first, none last), then priority, then manual order. */
export function sortByDue(steps: Step[]): Step[] {
  return [...steps].sort((a, b) => byDay(a.due, b.due) || priorityRank(a.priority) - priorityRank(b.priority) || byOrder(a, b));
}

/* ---------- Chapters and sub-groups ---------- */

export const GROUP_MODES = ['all', 'chapter', 'time', 'priority'] as const;
export type GroupMode = (typeof GROUP_MODES)[number];

/** A chapter's own data; its steps carry its name in `chapter`. */
export type Chapter = { name: string; /** 'YYYY-MM-DD' */ due?: string; /** Explicit position; chapters without one follow, by their first step. */ order?: number; /** Workouts: how many times the block is done in a row. */ rounds?: number };

export const MAX_CHAPTER = 40;
/** A chapter name as stored: trimmed, one line, bounded. Empty means no chapter. */
export const cleanChapter = (s: string | undefined): string | undefined => s?.replace(/\s+/g, ' ').trim().slice(0, MAX_CHAPTER) || undefined;

/** The chapters in use, in the order of their first step. */
export function chapterNames(steps: Step[]): string[] {
  const seen: string[] = [];
  for (const s of [...steps].sort(byOrder)) if (s.chapter && !seen.includes(s.chapter)) seen.push(s.chapter);
  return seen;
}

/**
 * The goal's chapters in display order: those with an explicit position first
 * (by position), then the others by their first step; chapters that have
 * metadata but no step yet come last of the others.
 */
export function chapterList(chapters: Chapter[] | undefined, steps: Step[]): Chapter[] {
  const inUse = chapterNames(steps);
  const meta = new Map((chapters ?? []).map((c) => [c.name, c]));
  const names = [...inUse, ...(chapters ?? []).map((c) => c.name).filter((n) => !inUse.includes(n))];
  const all = names.map((name, i) => ({ c: { ...meta.get(name), name } as Chapter, i }));
  return all
    .sort((a, b) => (a.c.order !== undefined ? 0 : 1) - (b.c.order !== undefined ? 0 : 1) || (a.c.order ?? 0) - (b.c.order ?? 0) || a.i - b.i)
    .map((x) => x.c);
}

/** Sets or creates a chapter's data (name, due day, position); empty fields are dropped. */
export function saveChapter(chapters: Chapter[] | undefined, name: string, patch: { due?: string; order?: number; rounds?: number }): Chapter[] {
  const rest = (chapters ?? []).filter((c) => c.name !== name);
  const old = (chapters ?? []).find((c) => c.name === name);
  const next: Chapter = { name };
  const due = 'due' in patch ? patch.due : old?.due;
  const order = 'order' in patch ? patch.order : old?.order;
  if (isDay(due)) next.due = due;
  const rounds = 'rounds' in patch ? patch.rounds : old?.rounds;
  if (order !== undefined) next.order = order;
  if (rounds && rounds > 1) next.rounds = rounds;
  return [...rest, next];
}

/**
 * Renames a chapter on the goal and on its steps. Renaming onto an existing
 * chapter merges into it (the target keeps its own data, the source's fills gaps).
 */
export function renameChapter(chapters: Chapter[] | undefined, steps: Step[], from: string, to: string): { chapters: Chapter[] | undefined; stepIds: string[] } {
  const name = cleanChapter(to);
  if (!name || name === from) return { chapters, stepIds: [] };
  const stepIds = steps.filter((s) => s.chapter === from).map((s) => s.id);
  const src = (chapters ?? []).find((c) => c.name === from);
  const dst = (chapters ?? []).find((c) => c.name === name);
  const merged: Chapter | undefined = src || dst ? { ...src, ...dst, name } : undefined;
  if (merged?.due === undefined) delete merged?.due;
  const list = (chapters ?? []).filter((c) => c.name !== from && c.name !== name);
  return { chapters: merged ? [...list, merged] : chapters?.length ? list : chapters, stepIds };
}

/** Drops a chapter's data (its steps are moved to no chapter by the caller). */
export const removeChapter = (chapters: Chapter[] | undefined, name: string): Chapter[] | undefined => {
  const next = (chapters ?? []).filter((c) => c.name !== name);
  return next.length ? next : undefined;
};

/** The display order written as explicit positions, with one chapter moved. */
export function moveChapter(list: Chapter[], name: string, dir: -1 | 1): Chapter[] {
  const i = list.findIndex((c) => c.name === name);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= list.length) return list.map((c, k) => ({ ...c, order: k }));
  const next = [...list];
  [next[i], next[j]] = [next[j], next[i]];
  return next.map((c, k) => ({ ...c, order: k }));
}

export type StepGroup = {
  /** A chapter's name ('' for the steps outside any chapter), a time bucket or a priority. */
  key: string;
  steps: Step[];
  done: number;
  /** Mean progress of its steps, 0 to 1. */
  progress: number;
  /** Chapter groups: its due day. */
  due?: string;
  /** Time groups: the chapters falling due in the bucket, one mark each. */
  marks?: { name: string; due: string }[];
};

export const TIME_BUCKETS = ['late', 'today', 'week', 'later', 'none'] as const;
export type TimeBucket = (typeof TIME_BUCKETS)[number];

/** Where a step's due day falls: overdue, today, within the next 7 days, later, or no day. */
export function timeBucket(due: string | undefined, today: string): TimeBucket {
  if (!isDay(due)) return 'none';
  const d = daysBetween(today, due);
  return d < 0 ? 'late' : d === 0 ? 'today' : d <= 7 ? 'week' : 'later';
}

const makeGroup = (key: string, steps: Step[], extra: Partial<StepGroup> = {}): StepGroup => ({ ...extra, ...baseGroup(key, steps) });
const baseGroup = (key: string, steps: Step[]): StepGroup => ({ key, steps, done: steps.filter(isStepDone).length, progress: goalProgress(steps) });

/**
 * A goal's steps split into sub-groups, each with its own progress. Empty
 * groups are left out. 'all' is a single group. Chapters keep the order of
 * their first step, the steps outside any chapter come last (key '').
 */
export function groupSteps(steps: Step[], mode: GroupMode, today: string, chapters?: Chapter[]): StepGroup[] {
  const ordered = [...steps].sort(byOrder);
  if (mode === 'all') return ordered.length ? [makeGroup('all', ordered)] : [];
  if (mode === 'chapter') {
    const named = chapterList(chapters, ordered).map((c) => makeGroup(c.name, ordered.filter((s) => s.chapter === c.name), { due: c.due }));
    const loose = ordered.filter((s) => !s.chapter);
    return loose.length ? [...named, makeGroup('', loose)] : named;
  }
  if (mode === 'time') {
    const open = chapterList(chapters, ordered).filter((c) => c.due && !chapterDone(c.name, ordered));
    return TIME_BUCKETS.map((k) =>
      makeGroup(k, sortByDue(ordered.filter((s) => timeBucket(s.due, today) === k)), {
        marks: open.filter((c) => timeBucket(c.due, today) === k).map((c) => ({ name: c.name, due: c.due! })),
      }),
    ).filter((g) => g.steps.length || g.marks?.length);
  }
  return PRIORITIES.slice()
    .sort((a, b) => priorityRank(a) - priorityRank(b))
    .map((p) => makeGroup(p, ordered.filter((s) => (s.priority ?? 'none') === p)))
    .filter((g) => g.steps.length);
}

/** A chapter with steps, all done. */
export function chapterDone(name: string, steps: Step[]): boolean {
  const own = steps.filter((s) => s.chapter === name);
  return own.length > 0 && own.every(isStepDone);
}

/**
 * Chapters of active goals that fall due today or are overdue and not finished:
 * soonest first, one per chapter (not per step), however many steps it has.
 */
export function dueChapters(goals: Goal[], steps: Step[], today: string): { goalId: string; name: string; due: string; left: number }[] {
  const out: { goalId: string; name: string; due: string; left: number }[] = [];
  for (const g of goals) {
    if (g.archived) continue;
    const own = steps.filter((s) => s.goalId === g.id);
    for (const c of g.chapters ?? []) {
      if (!isDay(c.due) || c.due > today || chapterDone(c.name, own)) continue;
      const left = own.filter((s) => s.chapter === c.name && !isStepDone(s)).length;
      out.push({ goalId: g.id, name: c.name, due: c.due, left });
    }
  }
  return out.sort((a, b) => (a.due < b.due ? -1 : a.due > b.due ? 1 : a.name.localeCompare(b.name)));
}

/* ---------- Calendar days ---------- */

const pad = (n: number) => String(n).padStart(2, '0');
const toDay = (d: Date) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
const fromDay = (day: string) => {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
};

export const isDay = (s: string | undefined): s is string => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s) && toDay(fromDay(s)) === s;

/** The device's calendar day. */
export const localDay = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** The calendar day at `at` in a time zone (IANA name). */
export function dayIn(tz: string, at: number): string {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(at));
  const v = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  return `${v('year')}-${v('month')}-${v('day')}`;
}

export function addDays(day: string, n: number): string {
  const d = fromDay(day);
  d.setUTCDate(d.getUTCDate() + n);
  return toDay(d);
}

/** 0 = Sunday … 6 = Saturday. */
export const weekday = (day: string) => fromDay(day).getUTCDay();

/** Whole days from `from` to `to` (negative when `to` is earlier). */
export const daysBetween = (from: string, to: string) => Math.round((fromDay(to).getTime() - fromDay(from).getTime()) / 86_400_000);

/* ---------- Postpone ---------- */

export const POSTPONE = ['tomorrow', 'weekend', 'nextWeek', 'pick', 'someday'] as const;
export type PostponeChoice = (typeof POSTPONE)[number];

/**
 * The new due day for a choice, from `today` (the person's calendar day):
 * - tomorrow;
 * - this weekend: the coming Saturday; on a Saturday, Sunday; on a Sunday, next Saturday;
 * - next week: the coming Monday (a week later on a Monday);
 * - pick: the picked day;
 * - someday: no date.
 */
export function postponeDay(choice: PostponeChoice, today: string, picked?: string): string | undefined {
  const wd = weekday(today);
  switch (choice) {
    case 'tomorrow':
      return addDays(today, 1);
    case 'weekend':
      return addDays(today, wd === 6 ? 1 : (6 - wd + 7) % 7 || 7);
    case 'nextWeek':
      return addDays(today, (1 - wd + 7) % 7 || 7);
    case 'pick':
      return isDay(picked) ? picked : undefined;
    case 'someday':
      return undefined;
  }
}

/** What postponing writes: the new day, and one more push-back when it had a day. */
export function postponePatch(step: Pick<Step, 'due' | 'postponed'>, choice: PostponeChoice, today: string, picked?: string): Pick<Step, 'due' | 'postponed'> {
  const due = postponeDay(choice, today, picked);
  const moved = !!step.due && step.due !== due;
  return { due, postponed: (step.postponed ?? 0) + (moved ? 1 : 0) };
}

/** Shown quietly from this many push-backs. */
export const POSTPONED_SHOWN = 3;

/* ---------- Due ---------- */

export type DueState = 'overdue' | 'today' | 'tomorrow' | 'later';

export function dueState(step: Pick<Step, 'due'>, today: string): DueState | undefined {
  if (!step.due) return undefined;
  if (step.due < today) return 'overdue';
  if (step.due === today) return 'today';
  return step.due === addDays(today, 1) ? 'tomorrow' : 'later';
}

const activeGoals = (goals: Goal[]) => new Set(goals.filter((g) => !g.archived).map((g) => g.id));

/** The goal's next step to do with a date. */
export function nextDue(steps: Step[]): Step | undefined {
  return sortByDue(steps.filter((s) => s.due && !isStepDone(s)))[0];
}

/** Steps of active goals due today or late, not done: soonest first. */
export function dueSteps(goals: Goal[], steps: Step[], today: string): Step[] {
  const active = activeGoals(goals);
  return sortByDue(steps.filter((s) => active.has(s.goalId) && s.due && s.due <= today && !isStepDone(s)));
}

/** Steps whose reminder rings today: on, due today, not done, goal active. */
export function stepsToRemind(goals: Goal[], steps: Step[], today: string): Step[] {
  const active = activeGoals(goals);
  return steps.filter((s) => s.remind && s.due === today && active.has(s.goalId) && !isStepDone(s));
}

/* ---------- Editing ---------- */

export const MAX_BULK_STEPS = 50;

/** One entry per line, trimmed, empty lines ignored; commas stay in the text. */
const lines = (text: string) =>
  text
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean);

/** A multiline paste → step titles, 50 at most. */
export const parseStepLines = (text: string) => lines(text).slice(0, MAX_BULK_STEPS);

/** One stop per line, 2 to 10; undefined if fewer than 2. */
export function parseStops(text: string): string[] | undefined {
  const stops = lines(text).slice(0, MAX_STOPS);
  return stops.length >= MIN_STOPS ? stops : undefined;
}

/** "4,5" → 4.5; undefined when not a number ≥ 0. Outside French (`french` false), "1,000" is a thousand. */
export function parseAmount(text: string, french = true): number | undefined {
  const t = text.trim();
  const n = Number(!french && /^[1-9]\d{0,2}(,\d{3})+(\.\d*)?$/.test(t) ? t.replace(/,/g, '') : t.replace(',', '.'));
  return text.trim() && Number.isFinite(n) && n >= 0 ? n : undefined;
}

/** Fields for a new step of a kind, with sensible starting values. */
export function kindDefaults(kind: StepKind, stops: string[]): Partial<Step> {
  if (kind === 'check') return { done: false };
  if (kind === 'timer') return { done: false, durationSec: 300 };
  if (kind === 'slider') return { stops, stop: 0 };
  if (kind === 'counter') return { value: 0, target: 5 };
  return { value: 0, target: 10 };
}

/** The fields a kind does not use, cleared when a step changes kind. */
export function clearOtherKinds(kind: StepKind): Partial<Step> {
  const all: Partial<Step> = {
    done: undefined, stops: undefined, stop: undefined, value: undefined, target: undefined, unit: undefined,
    durationSec: undefined, endsAt: undefined, leftSec: undefined, doneBy: undefined, stopBy: undefined, contrib: undefined,
  };
  const keep: Record<StepKind, (keyof Step)[]> = {
    check: ['done', 'doneBy'],
    slider: ['stops', 'stop', 'stopBy'],
    counter: ['value', 'target', 'contrib'],
    number: ['value', 'target', 'unit', 'contrib'],
    timer: ['done', 'doneBy', 'durationSec', 'endsAt', 'leftSec'],
  };
  for (const k of keep[kind]) delete all[k];
  return all;
}
