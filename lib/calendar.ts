// What falls on which day: reminders, appointments, stock changes and run-outs, goal steps,
// chapters and targets. Pure and unit-tested; the calendar in Plan draws it.
// Past days show what had a date; repeating reminders are shown from today on, since what was
// done on a past day isn't known.

import { dayKey } from './diabetes';
import { type Accent, type Goal, isStepDone, type Step } from './goals';
import { DAY_MS, type Item, type See, status } from './predict';
import { addDays, changeDue, cycleDays, gridDay, hasAt, isOnce, isRoutine, monthsOf, nextRoutine, type Reminder, resolve, startOfDay, weekdaysOf } from './reminders';

export type CalKind = 'reminder' | 'appointment' | 'change' | 'runout' | 'step' | 'chapter' | 'goal';

export type CalEvent = {
  /** Unique within a day. */
  key: string;
  day: string;
  kind: CalKind;
  title: string;
  /** What it belongs to: a goal's title, a practitioner. */
  sub?: string;
  /** A set moment (epoch ms); none = the whole day. */
  at?: number;
  /** Every day: left out of the month's dots and of the list, shown on the day itself. */
  daily?: boolean;
  done?: boolean;
  late?: boolean;
  /** A repeating appointment's next date, proposed but not booked. */
  proposed?: boolean;
  accent?: Accent;
  reminderId?: string;
  itemId?: string;
  goalId?: string;
};

export type CalInput = {
  now: number;
  reminders: Reminder[];
  items?: Item[];
  /** How each item is looked at (`resolveItem`). */
  see?: See;
  goals?: Goal[];
  steps?: Step[];
  pump?: boolean;
};

/** Every day from `from` to `to`, both included. */
export function daysBetween(from: string, to: string): string[] {
  const out: string[] = [];
  for (let d = from; d <= to && out.length < 400; d = addDays(d, 1)) out.push(d);
  return out;
}

/** The weeks (Monday first) that hold this month, as day keys: 4 to 6 rows of 7. */
export function monthGrid(month: string): string[] {
  const first = startOfDay(`${month}-01`);
  const lead = (new Date(first).getDay() + 6) % 7;
  const start = addDays(first, -lead);
  const last = new Date(first);
  last.setMonth(last.getMonth() + 1, 0);
  const trail = 6 - ((last.getDay() + 6) % 7);
  return daysBetween(start, addDays(last.getTime(), trail));
}

/** Monday to Sunday around this day. */
export const weekOf = (day: string): string[] => {
  const start = addDays(day, -((new Date(startOfDay(day)).getDay() + 6) % 7));
  return daysBetween(start, addDays(start, 6));
};

/** 'YYYY-MM' of a day key, and the month n months away. */
export const monthOf = (day: string) => day.slice(0, 7);
export function addMonths(month: string, n: number): string {
  const d = new Date(startOfDay(`${month}-01`));
  d.setMonth(d.getMonth() + n, 1);
  return dayKey(d).slice(0, 7);
}

const order = (a: CalEvent, b: CalEvent) => (a.at === undefined ? -1 : 0) - (b.at === undefined ? -1 : 0) || (a.at ?? 0) - (b.at ?? 0) || a.title.localeCompare(b.title);

/** What falls on each day from `from` to `to` (at most about a year), keyed by day, sorted: whole days first, then by time. */
export function calendar(input: CalInput, from: string, to: string): Map<string, CalEvent[]> {
  const { now } = input;
  const today = dayKey(new Date(now));
  const out = new Map<string, CalEvent[]>();
  const put = (e: CalEvent) => {
    if (e.day < from || e.day > to) return;
    const list = out.get(e.day) ?? [];
    if (!list.some((x) => x.key === e.key)) list.push(e);
    out.set(e.day, list);
  };
  const end = startOfDay(to) + DAY_MS;
  const ctx = { now, items: input.items, pump: input.pump };

  for (const r of input.reminders) {
    if (!r.enabled) continue;
    const base = { reminderId: r.id, title: r.title, kind: 'reminder' as const };
    if (isRoutine(r)) {
      const every = Math.max(1, Math.round(r.everyDays ?? 1));
      const shown = resolve(r, ctx);
      let at = nextRoutine(r, startOfDay(from > today ? from : today));
      for (let n = 0; at !== null && at < end && n < 400; n++) {
        const day = dayKey(new Date(at));
        const done = day === today && shown.state === 'done';
        const late = day === today && shown.state === 'overdue';
        put({ ...base, title: shown.title, key: `r:${r.id}:${day}`, day, at, daily: every === 1 && !weekdaysOf(r).length && !monthsOf(r), ...(done ? { done } : late ? { late } : {}) });
        at = nextRoutine(r, startOfDay(at) + DAY_MS);
      }
    } else if (isOnce(r)) {
      const shown = resolve(r, ctx);
      const at = Date.parse(r.at!);
      put({ ...base, key: `o:${r.id}`, day: dayKey(new Date(at)), at, ...(shown.state === 'done' ? { done: true } : shown.state === 'overdue' ? { late: true } : {}) });
    } else if (hasAt(r)) {
      const shown = resolve(r, ctx);
      const at = Date.parse(r.at!);
      const sub = r.practitioner || undefined;
      put({ ...base, kind: 'appointment', key: `a:${r.id}`, day: dayKey(new Date(at)), at, sub, ...(at + 3_600_000 < now ? { done: true } : {}) });
      if (shown.next) put({ ...base, kind: 'appointment', key: `a:${r.id}:next`, day: dayKey(new Date(shown.next)), at: shown.next, sub, proposed: true });
    } else if (r.kind === 'change') {
      const item = input.items?.find((i) => i.id === r.itemId);
      const due = changeDue(item);
      if (due === null || !item) continue;
      const every = item.changeEveryDays! * DAY_MS;
      for (let at = due, n = 0; at < end && n < 400; at += every, n++) {
        put({ ...base, kind: 'change', title: item.name, itemId: item.id, key: `c:${r.id}:${n}`, day: dayKey(new Date(at)), at, ...(n === 0 && at < now ? { late: true } : {}) });
      }
    } else if (r.nextDue) {
      const every = cycleDays(r);
      let day = r.nextDue;
      for (let n = 0; day <= to && n < 400; n++) {
        put({ ...base, key: `d:${r.id}:${day}`, day, ...(n === 0 && day < today ? { late: true } : {}) });
        if (!every) break;
        day = monthsOf(r) || weekdaysOf(r).length ? dayKey(new Date(gridDay(r, startOfDay(r.nextDue), startOfDay(addDays(day, 1))))) : addDays(day, every);
      }
    }
  }

  // The day a stock item is expected to run out, from today on.
  for (const item of input.items ?? []) {
    const out = status(input.see?.(item) ?? item, now).runOutAt;
    if (out === null || !Number.isFinite(out)) continue;
    const day = dayKey(new Date(Math.max(out, now)));
    put({ key: `o:${item.id}`, day, kind: 'runout', title: item.name, itemId: item.id });
  }

  const goals = new Map((input.goals ?? []).filter((g) => !g.archived).map((g) => [g.id, g]));
  for (const s of input.steps ?? []) {
    const g = goals.get(s.goalId);
    if (!g || !s.due) continue;
    const done = isStepDone(s);
    put({ key: `s:${s.id}`, day: s.due, kind: 'step', title: s.title, sub: g.title, goalId: g.id, accent: g.accent, ...(done ? { done } : !done && s.due < today ? { late: true } : {}) });
  }
  for (const g of goals.values()) {
    if (g.target) put({ key: `g:${g.id}`, day: g.target, kind: 'goal', title: g.title, goalId: g.id, accent: g.accent });
    for (const ch of g.chapters ?? []) if (ch.due) put({ key: `h:${g.id}:${ch.name}`, day: ch.due, kind: 'chapter', title: ch.name, sub: g.title, goalId: g.id, accent: g.accent });
  }

  for (const list of out.values()) list.sort(order);
  return out;
}

/** What is shown on its own line: all but what comes back every day, unless that is late. */
export const standsOut = (e: CalEvent) => !e.daily || !!e.late;

/** The order of a month's cell, which has room for few: what happens at a time first, stock and changes after. */
export const forCell = (events: CalEvent[]) => {
  const rank = (e: CalEvent) => (e.kind === 'runout' || e.kind === 'change' ? 2 : e.at !== undefined ? 0 : 1);
  return events.filter(standsOut).sort((a, b) => rank(a) - rank(b));
};

export type AheadGroup = 'today' | 'tomorrow' | 'week' | 'later';

/** The coming days that have something, in order, each with the group it is listed under. A week ends on Sunday. */
export function ahead(events: Map<string, CalEvent[]>, today: string): { day: string; group: AheadGroup; events: CalEvent[] }[] {
  const tomorrow = addDays(today, 1);
  const sunday = weekOf(today)[6];
  return [...events.keys()]
    .filter((day) => day >= today)
    .sort()
    .map((day) => ({
      day,
      group: (day === today ? 'today' : day === tomorrow ? 'tomorrow' : day <= sunday ? 'week' : 'later') as AheadGroup,
      events: events.get(day)!.filter(standsOut),
    }))
    .filter((d) => d.events.length > 0);
}
