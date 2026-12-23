// The pages of the look back, from its figures: one idea and one large number
// each. A page with nothing is left out, never shown as a zero. Pure.

import { formatGlucose, type Unit } from './diabetes';
import type { Health, Period, Recap } from './wrapped';
import type { WrappedWords } from './wrappedText';

export type PageId = 'days' | 'reminders' | 'habit' | 'goals' | 'lists' | 'meals' | 'workouts' | 'week' | 'end' | 'health';

/**
 * What a shared picture says. Built only from counts, the period and fixed words:
 * no name, no medicine, item, reminder or list title ever gets in.
 */
export type Picture = { eyebrow: string; big: string; label: string };

export type Page = {
  id: PageId;
  eyebrow: string;
  big?: string;
  title: string;
  lines: string[];
  note?: string;
  picture?: Picture;
};

/** The heading over every page. */
export function titleOf(r: Recap, w: WrappedWords): string {
  const p: Period = r.period;
  if (p.kind === 'month') return w.monthTitle(p.year, p.month);
  return r.cut && r.days ? w.sinceTitle(p.year, r.since!) : w.yearTitle(p.year);
}

/** The period, on each picture: a month or a year begun part-way says from when. */
function labelOf(r: Recap, w: WrappedWords): string {
  const p = r.period;
  if (p.kind === 'year') return r.cut ? w.sinceLabel(r.since!) : String(p.year);
  return r.cut ? w.monthFrom(p.year, p.month, r.since!) : w.monthName(p.year, p.month);
}

/** Empty when nothing was noted in the period. */
export function pagesOf(r: Recap, w: WrappedWords): Page[] {
  if (!r.days) return [];
  const pages: Page[] = [];
  const picture = (n: number, label: string): Picture => ({ eyebrow: labelOf(r, w), big: String(n), label });
  const add = (id: PageId, eyebrow: string, n: number, title: string, lines: string[] = [], note?: string, shared: string = title) =>
    pages.push({ id, eyebrow, big: String(n), title, lines, note, picture: picture(n, shared) });

  const first = [r.cut ? w.since(r.since!) : '', r.cut && r.period.kind === 'year' ? w.notAYear : '', r.ongoing ? w.soFar : '', r.cut ? '' : w.kind];
  add('days', w.daysEyebrow, r.days, w.days(r.days), first.filter(Boolean));
  if (r.reminders) add('reminders', w.remindersEyebrow, r.reminders.count, w.reminders(r.reminders.count), [w.remindersLine], r.reminders.partial ? w.partial : undefined);
  if (r.habit) add('habit', w.habitEyebrow, r.habit.days, w.habit(r.habit.days, r.habit.title), [w.habitLine], undefined, w.habitShared(r.habit.days));
  if (r.goals) {
    const { finished, steps } = r.goals;
    if (finished) add('goals', w.goalsEyebrow, finished, w.finished(finished), steps ? [w.andSteps(steps)] : []);
    else add('goals', w.goalsEyebrow, steps, w.steps(steps));
  }
  if (r.lists) add('lists', w.listsEyebrow, r.lists, w.lists(r.lists), [], w.listsNote);
  if (r.meals) add('meals', w.mealsEyebrow, r.meals.count, w.meals(r.meals.count), r.meals.usual ? [w.usual(r.meals.usual.name, r.meals.usual.count)] : []);
  if (r.workouts) add('workouts', w.workoutsEyebrow, r.workouts.count, w.workouts(r.workouts.count), r.workouts.minutes ? [w.minutes(r.workouts.minutes)] : []);
  if (r.week) add('week', w.weekEyebrow, r.week.closed, w.week(r.week.closed), [w.weekLine(r.week.from, r.week.to)]);
  if (r.meeds) add('end', w.endEyebrow, r.meeds, w.meeds(r.meeds), [w.thanks, w.quiet]);
  else pages.push({ id: 'end', eyebrow: w.endEyebrow, title: w.thanks, lines: [w.quiet] });
  return pages;
}

/** The page of measures: the first figure large, the others as lines. Never a picture. */
export function healthPage(h: Health, unit: Unit, w: WrappedWords, num: (v: string | number) => string): Page {
  const one = (v: number) => num(Math.round(v * 10) / 10);
  const rows: { big: string; title: string; line: string }[] = [];
  if (h.glucose) {
    const avg = w.average(num(formatGlucose(h.glucose.avg, unit)), unit);
    rows.push({ big: `${h.glucose.tir}%`, title: w.tir, line: `${avg} ${w.readings(h.glucose.count)}` });
  }
  if (h.mood) rows.push({ big: one(h.mood.avg), title: w.moodBig, line: w.mood(one(h.mood.avg), h.mood.days) });
  if (h.pain) rows.push({ big: one(h.pain.avg), title: w.painBig, line: w.pain(one(h.pain.avg), h.pain.days) });
  if (h.insulin) rows.push({ big: String(h.insulin), title: w.insulinBig(h.insulin), line: w.insulin(h.insulin) });
  if (h.tests) rows.push({ big: String(h.tests), title: w.testsBig(h.tests), line: w.tests(h.tests) });
  const [head, ...rest] = rows;
  // The first line says what the large number covers; a plain count would only repeat it.
  const lines = (h.glucose || h.mood || h.pain ? rows : rest).map((x) => x.line);
  return { id: 'health', eyebrow: w.healthEyebrow, big: head.big, title: head.title, lines, note: [h.sensorPartial ? w.sensorPartial : '', w.healthNote].filter(Boolean).join(' ') };
}
