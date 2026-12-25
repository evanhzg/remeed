// The weekly review: the last 7 days beside the 7 before. Pure, descriptive
// only: what happened and what is coming, never what to do about it.

import { classify, dayKey, MIN_SHARE_READINGS } from './diabetes';
import type { Check } from './care';
import { type Days, glucoseOn, moodOn } from './days';
import type { Entry, Settings } from './diabetes';
import type { Goal, Step } from './goals';
import { DAY_MS, type Item, type See, status } from './predict';
import { type Reminder, resolveAll, startOfDay } from './reminders';
import { closedRhythm, onTimeRhythm, type Rhythm, windowDays } from './rhythm';

export type Pair = { cur: number | null; prev: number | null };

export type Week = {
  days: string[];
  prevDays: string[];
  /** Share of the doses noted, 0–100, and one value a day (null: none due). */
  doses: (Pair & { perDay: (number | null)[]; taken: number; planned: number }) | null;
  /** Time in range (0–100) and average (mg/dL), one TIR a day. */
  glucose: { tir: Pair; avg: Pair; count: number; perDay: (number | null)[] } | null;
  closed: { cur: number; prev: number; perDay: boolean[] };
  mood: (Pair & { perDay: (number | null)[] }) | null;
  rhythm: { closed: Rhythm; onTime: Rhythm };
  /** Running out within the next 7 days, soonest first. */
  runout: { id: string; name: string; at: number }[];
  /** Appointments in the next 7 days, soonest first. */
  appointments: { id: string; title: string; practitioner?: string; at: number; timed: boolean }[];
  /** Goal steps that reached 100 % in each week. */
  steps: { cur: number; prev: number; titles: string[] } | null;
};

export type WeekInput = {
  now: number;
  days: Days | null;
  /** Glucose entries, sensor readings included (cgm.ts withReadings). */
  entries: Entry[];
  settings: Settings;
  /** Only when the person follows their glucose. */
  diabetes: boolean;
  checks: Check[];
  items: Item[];
  /** How each item is looked at (`resolveItem`). */
  see?: See;
  reminders: Reminder[];
  goals: Goal[];
  steps: Step[];
};

const pct = (a: number, b: number) => (b > 0 ? Math.round((100 * a) / b) : null);
const avgOf = (v: number[]) => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : null);

/** Time in range (0–100), average (mg/dL) and number of readings over these days. */
export function glucoseOver(entries: Entry[], days: string[], s: Settings) {
  const set = new Set(days);
  const g = entries.filter((e) => e.kind === 'glucose' && set.has(dayKey(e.at)));
  if (!g.length) return { tir: null, avg: null, count: 0 };
  return { tir: pct(g.filter((e) => classify(e.value, s) === 'in').length, g.length), avg: avgOf(g.map((e) => e.value)), count: g.length };
}

function dosesOver(rec: Days | null, days: string[]) {
  let taken = 0;
  let planned = 0;
  for (const d of days) {
    const x = rec?.doses?.[d];
    if (!x) continue;
    taken += x.taken;
    planned += x.planned;
  }
  return { taken, planned, share: pct(taken, planned) };
}

export function weekReview(input: WeekInput): Week {
  const { now } = input;
  const days = windowDays(7, now);
  const prevDays = windowDays(7, now, 7);

  const dc = dosesOver(input.days, days);
  const dp = dosesOver(input.days, prevDays);
  const doses = dc.planned
    ? {
        cur: dc.share,
        prev: dp.share,
        taken: dc.taken,
        planned: dc.planned,
        perDay: days.map((d) => {
          const x = input.days?.doses?.[d];
          return x && x.planned ? pct(x.taken, x.planned) : null;
        }),
      }
    : null;

  const gc = input.diabetes ? glucoseOver(input.entries, days, input.settings) : null;
  const gp = input.diabetes ? glucoseOver(input.entries, prevDays, input.settings) : null;
  const glucose =
    gc && gp && gc.count
      ? // A share of a handful of readings is not compared with.
        { tir: { cur: gc.tir, prev: gp.count < MIN_SHARE_READINGS ? null : gp.tir }, avg: { cur: gc.avg, prev: gp.avg }, count: gc.count, perDay: days.map((d) => glucoseOn(input.entries, d, input.settings)?.tir ?? null) }
      : null;

  const closedSet = new Set(input.days?.closed ?? []);
  const closed = {
    cur: days.filter((d) => closedSet.has(d)).length,
    prev: prevDays.filter((d) => closedSet.has(d)).length,
    perDay: days.map((d) => closedSet.has(d)),
  };

  const moodDays = days.map((d) => moodOn(input.checks, d));
  const moodCur = avgOf(moodDays.filter((v): v is number => v !== null));
  const moodPrev = avgOf(prevDays.map((d) => moodOn(input.checks, d)).filter((v): v is number => v !== null));
  const mood = moodCur === null ? null : { cur: moodCur, prev: moodPrev, perDay: moodDays };

  const horizon = now + 7 * DAY_MS;
  const runout = input.items
    .map((i) => ({ id: i.id, name: i.name, at: status(input.see?.(i) ?? i, now).runOutAt }))
    .filter((x): x is { id: string; name: string; at: number } => x.at !== null && x.at <= horizon)
    .sort((a, b) => a.at - b.at);

  const from = startOfDay(now);
  const appointments = resolveAll(
    input.reminders.filter((r) => r.kind === 'appointment'),
    { now },
  )
    .filter((r) => r.dueAt !== null && r.dueAt >= from && r.dueAt <= horizon && r.state !== 'done' && r.state !== 'overdue')
    .map((r) => ({ id: r.id, title: r.title, ...(r.practitioner ? { practitioner: r.practitioner } : {}), at: r.dueAt!, timed: !!r.at }))
    .sort((a, b) => a.at - b.at);

  // Done between the first day's midnight and now.
  const start = startOfDay(Date.parse(`${days[0]}T12:00:00`));
  const prevStart = startOfDay(Date.parse(`${prevDays[0]}T12:00:00`));
  const live = new Set(input.goals.map((g) => g.id));
  const doneSteps = input.steps.filter((s) => s.doneAt && live.has(s.goalId));
  const curSteps = doneSteps.filter((s) => s.doneAt! >= start && s.doneAt! <= now).sort((a, b) => b.doneAt! - a.doneAt!);
  const prevCount = doneSteps.filter((s) => s.doneAt! >= prevStart && s.doneAt! < start).length;
  const steps = curSteps.length || prevCount ? { cur: curSteps.length, prev: prevCount, titles: curSteps.slice(0, 3).map((s) => s.title) } : null;

  return {
    days,
    prevDays,
    doses,
    glucose,
    closed,
    mood,
    rhythm: { closed: closedRhythm(input.days, days), onTime: onTimeRhythm(input.days, days) },
    runout,
    appointments,
    steps,
  };
}

/** The Sunday a weekly card belongs to: today on a Sunday, else the one before. */
export function weekKey(now: number): string {
  const d = new Date(now);
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() - d.getDay());
  return dayKey(d);
}

/** The weekly card on Today: Sunday from 18:00, and all of Monday. */
export function weekCardShown(now: number): boolean {
  const d = new Date(now);
  return (d.getDay() === 0 && d.getHours() >= 18) || d.getDay() === 1;
}
