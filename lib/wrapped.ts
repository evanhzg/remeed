// The look back: a month, or a year, from what the person noted. Pure and
// unit-tested; words are in wrappedText.ts, the pages in wrappedPages.ts.
// Only counts what the device still holds: nothing is guessed for what was
// pruned or removed. A day belongs to a period by its own calendar day
// ('YYYY-MM-DD' in the person's time zone), so no clock change moves it.

import { MIN_SHARE_READINGS } from './diabetes';
import { dayOf, isCheck, series, type Track } from './care';
import { dayKey, type Entry, type Settings } from './diabetes';
import { type Goal, isStepDone, type Step } from './goals';
import type { List, ListItem } from './lists';
import { fold } from './meals';
import { byDay, closedCounts, type Folded, type Meeds } from './meeds';
import { isPouchReminder } from './pouches';
import { CHECK_IN, type Reminder } from './reminders';
import type { Move } from './store';
import { glucoseOver } from './week';

/** Days with something noted before a period is offered on Today. */
export const FLOOR_DAYS = 5;
/** Days one reminder was done before it is called a habit. */
export const HABIT_MIN = 3;
/** Days closed in a week before it is shown as the gentlest. */
export const WEEK_MIN = 2;
/** Every reminder done is remembered since the day meeds began; before, only the latest ones. */
export const KEPT_SINCE = '2026-12-18';

export type Period = { kind: 'month'; year: number; /** 0 = January. */ month: number } | { kind: 'year'; year: number };
export type MonthPeriod = Extract<Period, { kind: 'month' }>;
export type YearPeriod = Extract<Period, { kind: 'year' }>;

const pad = (n: number) => String(n).padStart(2, '0');

/** From the address: ?month=2026-11 or ?year=2026; null for anything else. */
export function parsePeriod(q: { month?: unknown; year?: unknown }): Period | null {
  if (typeof q.month === 'string') {
    const m = /^(20\d\d)-(0[1-9]|1[0-2])$/.exec(q.month);
    return m ? { kind: 'month', year: +m[1], month: +m[2] - 1 } : null;
  }
  return typeof q.year === 'string' && /^20\d\d$/.test(q.year) ? { kind: 'year', year: +q.year } : null;
}

const prefixOf = (p: Period) => (p.kind === 'year' ? `${p.year}` : `${p.year}-${pad(p.month + 1)}`);
export const periodKey = (p: Period) => `${p.kind}:${prefixOf(p)}`;
export const periodQuery = (p: Period) => `${p.kind}=${prefixOf(p)}`;

/** First and last calendar day of a period. */
export function periodDays(p: Period): { from: string; to: string } {
  if (p.kind === 'year') return { from: `${p.year}-01-01`, to: `${p.year}-12-31` };
  const last = new Date(p.year, p.month + 1, 0, 12).getDate();
  return { from: `${prefixOf(p)}-01`, to: `${prefixOf(p)}-${pad(last)}` };
}

export type Input = {
  now: number;
  /** Typed in the log; sensor readings are not something the person noted. */
  entries: Entry[];
  tracks: Track[];
  reminders: Reminder[];
  moves: Move[];
  meeds: Meeds;
  goals: Goal[];
  steps: Step[];
  lists: List[];
  listEntries: ListItem[];
  closed: string[];
  /** Whose ticks count on a shared goal or list; 'me' always does. */
  actor: string;
};

export type Activity = {
  today: string;
  /** Every day with something noted, up to today. */
  days: Set<string>;
  /** The first of them. */
  since: string | null;
  /** Reminder id → the days it was done. */
  done: Map<string, Set<string>>;
  /** Older days, of which meeds only keep numbers. */
  folded?: Folded;
};

const typed = (e: Entry) => e.source !== 'pump' && !e.auto;

/** One pass over everything: what was done, and on which days. */
export function activity(input: Input): Activity {
  const today = dayKey(new Date(input.now));
  const days = new Set<string>();
  const done = new Map<string, Set<string>>();
  const mine = (who?: string) => !who || who === 'me' || who === input.actor;
  const note = (day: string) => {
    // Also refuses what a broken date gives.
    if (day >= '2000' && day <= today) days.add(day);
  };
  const at = (when: string | number) => dayKey(new Date(when));
  const did = (id: string, day: string) => {
    if (!(day >= '2000' && day <= today)) return;
    let set = done.get(id);
    if (!set) done.set(id, (set = new Set()));
    set.add(day);
    days.add(day);
  };

  for (const e of input.entries) if (typed(e)) note(at(e.at));
  for (const t of input.tracks) note(at(t.at));
  for (const m of input.moves) {
    // Someone of the circle acting on this stock is not the person's own note.
    if (m.by) continue;
    if (m.reason === 'use' && m.reminderId) did(m.reminderId, at(m.at));
    else note(at(m.at));
  }
  // What meeds remembered: reminders, steps, check-ins and closed days; after a month, only how many.
  for (const [key, day] of Object.entries(input.meeds.kept)) {
    if (key.startsWith('r:')) did(key.slice(2, key.lastIndexOf(':')), day);
    else note(day);
  }
  for (const day of Object.keys(closedCounts(input.meeds.folded))) note(day);
  for (const r of input.reminders) if (r.lastDone) did(r.id, at(r.lastDone));
  for (const s of input.steps) if (s.doneAt && mine(s.doneBy)) note(at(s.doneAt));
  for (const e of input.listEntries) {
    if (e.session) note(at(e.session.startedAt));
    else {
      if (mine(e.addedBy)) note(at(e.createdAt));
      if (e.done && e.doneAt) note(at(e.doneAt));
    }
  }
  for (const day of input.closed) note(day);

  let since: string | null = null;
  for (const d of days) if (since === null || d < since) since = d;
  return { today, days, since, done, folded: input.meeds.folded };
}

/** On how many days of the period each reminder was done. */
function doneIn(a: Activity, prefix: string): Map<string, number> {
  const until = a.folded?.until ?? '';
  const out = new Map<string, number>();
  /** Of the days closed, those the stores still remember one by one, by month. */
  const seen = new Map<string, number>();
  for (const [id, set] of a.done) {
    for (const d of set) {
      if (!d.startsWith(prefix) || d > a.today) continue;
      if (d > until) out.set(id, (out.get(id) ?? 0) + 1);
      else seen.set(`${d.slice(0, 7)} ${id}`, (seen.get(`${d.slice(0, 7)} ${id}`) ?? 0) + 1);
    }
  }
  for (const [month, by] of Object.entries(a.folded?.done ?? {})) {
    if (!month.startsWith(prefix)) continue;
    for (const [id, n] of Object.entries(by)) seen.set(`${month} ${id}`, Math.max(n, seen.get(`${month} ${id}`) ?? 0));
  }
  for (const [key, n] of seen) out.set(key.slice(8), (out.get(key.slice(8)) ?? 0) + n);
  return out;
}

export type Recap = {
  period: Period;
  /** First and last day looked at: the period's, the last being today while it runs. */
  from: string;
  to: string;
  since: string | null;
  /** Noting began after the period did: it is not the whole of it. */
  cut: boolean;
  /** The period isn't over. */
  ongoing: boolean;
  /** Days with something noted. */
  days: number;
  reminders: { count: number; /** The oldest ones may be missing. */ partial: boolean } | null;
  habit: { title: string; days: number } | null;
  goals: { steps: number; finished: number } | null;
  lists: number;
  meals: { count: number; usual: { name: string; count: number } | null } | null;
  workouts: { count: number; minutes: number } | null;
  week: { from: string; to: string; closed: number } | null;
  meeds: number;
};

const mondayOf = (day: string) => {
  const d = new Date(`${day}T12:00:00`);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return dayKey(d);
};
const plusDays = (day: string, n: number) => {
  const d = new Date(`${day}T12:00:00`);
  d.setDate(d.getDate() + n);
  return dayKey(d);
};

/** The week (Monday to Sunday) with the most days closed; then the most days noted, then the latest. */
function gentlest(closed: string[], days: string[], from: string, to: string): Recap['week'] {
  const weeks = new Map<string, { closed: number; noted: number }>();
  const of = (day: string) => {
    const key = mondayOf(day);
    let w = weeks.get(key);
    if (!w) weeks.set(key, (w = { closed: 0, noted: 0 }));
    return w;
  };
  for (const d of days) of(d).noted++;
  for (const d of new Set(closed)) if (d >= from && d <= to) of(d).closed++;
  let best: [string, { closed: number; noted: number }] | null = null;
  for (const [monday, w] of weeks) {
    if (w.closed < WEEK_MIN) continue;
    if (!best || w.closed - best[1].closed > 0 || (w.closed === best[1].closed && (w.noted - best[1].noted || (monday > best[0] ? 1 : -1)) > 0)) best = [monday, w];
  }
  if (!best) return null;
  const sunday = plusDays(best[0], 6);
  return { from: best[0] < from ? from : best[0], to: sunday > to ? to : sunday, closed: best[1].closed };
}

/** What the person usually wrote for a meal, when a name came back at least twice. */
function usualName(meals: Entry[]): { name: string; count: number } | null {
  const by = new Map<string, { name: string; count: number; last: string }>();
  for (const e of meals) {
    const name = e.note?.trim();
    if (!name || name.length > 40) continue;
    const key = fold(name);
    const m = by.get(key) ?? { name, count: 0, last: '' };
    m.count++;
    if (e.at >= m.last) Object.assign(m, { name, last: e.at });
    by.set(key, m);
  }
  const [best] = [...by.values()].filter((m) => m.count > 1).sort((a, b) => b.count - a.count || b.last.localeCompare(a.last));
  return best ? { name: best.name, count: best.count } : null;
}

export function recap(input: Input, period: Period, a: Activity = activity(input)): Recap {
  const prefix = prefixOf(period);
  const bounds = periodDays(period);
  const from = bounds.from;
  const to = bounds.to > a.today ? a.today : bounds.to;
  const within = (day: string) => day.startsWith(prefix) && day <= a.today;
  const inPeriod = (when: string | number) => within(dayKey(new Date(when)));
  const mine = (who?: string) => !who || who === 'me' || who === input.actor;
  const days = [...a.days].filter(within);

  let count = 0;
  let habit: Recap['habit'] = null;
  const titles = new Map(input.reminders.map((r) => [r.id, r]));
  for (const [id, n] of doneIn(a, prefix)) {
    count += n;
    const r = titles.get(id);
    // Insulin and glucose checks stay on the optional page of measures.
    if (!r || n < HABIT_MIN || r.kind === 'basal' || r.kind === 'check' || r.kind === 'appointment' || r.preset === CHECK_IN || isPouchReminder(r) || !r.title.trim()) continue;
    if (!habit || n > habit.days || (n === habit.days && r.title.localeCompare(habit.title) < 0)) habit = { title: r.title, days: n };
  }

  const steps = input.steps.filter((s) => s.doneAt && mine(s.doneBy) && isStepDone(s) && inPeriod(s.doneAt)).length;
  const byGoal = new Map<string, Step[]>();
  for (const s of input.steps) {
    const list = byGoal.get(s.goalId);
    if (list) list.push(s);
    else byGoal.set(s.goalId, [s]);
  }
  const finished = input.goals.filter((g) => {
    const list = byGoal.get(g.id);
    if (!list?.every((s) => isStepDone(s) && s.doneAt)) return false;
    return inPeriod(Math.max(...list.map((s) => s.doneAt!)));
  }).length;

  const routines = new Set(input.lists.filter((l) => l.kind === 'workout').map((l) => l.id));
  let lists = 0;
  let sessions = 0;
  let ms = 0;
  for (const e of input.listEntries) {
    if (e.session) {
      if (!inPeriod(e.session.startedAt)) continue;
      sessions++;
      ms += Math.max(0, e.session.endedAt - e.session.startedAt);
    } else if (e.done && e.doneAt && !routines.has(e.listId) && inPeriod(e.doneAt)) lists++;
  }

  const meals = input.entries.filter((e) => e.kind === 'carbs' && typed(e) && inPeriod(e.at));
  const meeds = byDay(input.meeds).reduce((n, d) => (within(d.day) ? n + d.total : n), 0);

  return {
    period,
    from,
    to,
    since: a.since,
    cut: a.since !== null && a.since > from,
    ongoing: bounds.to >= a.today,
    days: days.length,
    reminders: count ? { count, partial: from < KEPT_SINCE } : null,
    habit,
    goals: steps || finished ? { steps, finished } : null,
    lists,
    meals: meals.length ? { count: meals.length, usual: usualName(meals) } : null,
    workouts: sessions ? { count: sessions, minutes: Math.round(ms / 60_000) } : null,
    week: gentlest(input.closed, days, from, to),
    meeds,
  };
}

/* ---------- What is offered, and when ---------- */

/** By the calendar alone: the month before, from the 1st to the 7th; the year, from 26 December to 15 January. */
export function windows(now: number): { year: YearPeriod | null; month: MonthPeriod | null } {
  const d = new Date(now);
  const [y, m, day] = [d.getFullYear(), d.getMonth(), d.getDate()];
  const year: YearPeriod | null = m === 11 && day >= 26 ? { kind: 'year', year: y } : m === 0 && day <= 15 ? { kind: 'year', year: y - 1 } : null;
  const month: MonthPeriod | null = day <= 7 ? { kind: 'month', year: m === 0 ? y - 1 : y, month: (m + 11) % 12 } : null;
  return { year, month };
}

export type Card = { year: YearPeriod | null; month: MonthPeriod | null; /** Put away together. */ keys: string[] };

/** The card of Today: what the calendar offers, has enough noted and wasn't put away. */
export function cardFor(input: Input, put: readonly string[], a?: Activity): Card | null {
  const due = windows(input.now);
  if (!due.year && !due.month) return null;
  const act = a ?? activity(input);
  const offered = <P extends Period>(p: P | null): P | null => {
    if (!p || put.includes(periodKey(p))) return null;
    const prefix = prefixOf(p);
    let n = 0;
    for (const d of act.days) if (d.startsWith(prefix) && ++n >= FLOOR_DAYS) return p;
    return null;
  };
  const year = offered(due.year);
  const month = offered(due.month);
  if (!year && !month) return null;
  return { year, month, keys: [year, month].filter((p) => p !== null).map(periodKey) };
}

/** What can be looked back at afterwards, latest first: finished months, and the years once their time has come. */
export function pastPeriods(a: Activity): { years: YearPeriod[]; months: MonthPeriod[]; /** This year's, not offered yet. */ soon: number | null } {
  const months = new Set<string>();
  const years = new Set<number>();
  for (const d of a.days) {
    if (d.slice(0, 7) < a.today.slice(0, 7)) months.add(d.slice(0, 7));
    years.add(+d.slice(0, 4));
  }
  const open = (y: number) => a.today >= `${y}-12-26`;
  const now = +a.today.slice(0, 4);
  return {
    years: [...years].filter(open).sort((x, y) => y - x).map((year) => ({ kind: 'year', year })),
    months: [...months].sort().reverse().map((k) => ({ kind: 'month', year: +k.slice(0, 4), month: +k.slice(5) - 1 })),
    soon: years.has(now) && !open(now) ? now : null,
  };
}

/* ---------- The optional page of measures ---------- */

/** How long a phone keeps sensor readings (cgm.ts). */
const SENSOR_DAYS = 30;

export type HealthInput = {
  now: number;
  /** Typed entries and sensor readings. */
  entries: Entry[];
  tracks: Track[];
  settings: Settings;
  /** Only when the person follows their glucose. */
  diabetes: boolean;
  sensor: boolean;
};

export type Health = {
  glucose: { tir: number; avg: number; count: number } | null;
  /** Insulin entries typed in: how many, never how much. */
  insulin: number;
  mood: { avg: number; days: number } | null;
  pain: { avg: number; days: number } | null;
  tests: number;
  /** Older sensor readings are no longer on this device. */
  sensorPartial: boolean;
};

/** Descriptive only, with the calculations of the week (week.ts) and of the follow-up (care.ts). */
export function health(input: HealthInput, period: Period): Health | null {
  const prefix = prefixOf(period);
  const today = dayKey(new Date(input.now));
  const { from, to } = periodDays(period);
  const days: string[] = [];
  for (let d = from; d <= to && d <= today; d = plusDays(d, 1)) days.push(d);

  const g = input.diabetes ? glucoseOver(input.entries, days, input.settings) : null;
  const glucose = g && g.count >= MIN_SHARE_READINGS && g.tir !== null && g.avg !== null ? { tir: g.tir, avg: g.avg, count: g.count } : null;
  const insulin = input.diabetes ? input.entries.filter((e) => e.kind === 'insulin' && typed(e) && dayKey(e.at).startsWith(prefix)).length : 0;
  const tracks = input.tracks.filter((t) => dayOf(t.at).startsWith(prefix));
  const checks = tracks.filter(isCheck);
  const measure = (key: string) => {
    const values = series(checks, key, days).flatMap((p) => (p.value === null ? [] : [p.value]));
    return values.length ? { avg: values.reduce((x, y) => x + y, 0) / values.length, days: values.length } : null;
  };
  const out: Health = {
    glucose,
    insulin,
    mood: measure('mood'),
    pain: measure('pain'),
    tests: tracks.length - checks.length,
    sensorPartial: input.diabetes && input.sensor && from < plusDays(today, -SENSOR_DAYS),
  };
  return out.glucose || out.insulin || out.mood || out.pain || out.tests ? out : null;
}
