// "Vos habituels": the meals a person logs often or lately, by name, with the carbs they usually
// count for them. Only what they recorded before, from the log and the saved meals. Pure.

import type { Entry } from './diabetes';
import { fold, type Option } from './meals';

export type UsualMeal = {
  key: string;
  name: string;
  /** What they wrote most often for it (the latest, when tied). */
  carbs: number;
  count: number;
  last: string;
  /** The saved food or meal of that name, whose use then counts. */
  optionId?: string;
};

const NAME_MAX = 40;

export function usualMeals(entries: readonly Entry[], options: readonly Option[], limits = { usual: 4, recent: 3 }) {
  const logged = new Map<string, { name: string; last: string; values: { at: string; carbs: number }[] }>();
  for (const e of entries) {
    const name = e.note?.trim();
    if (e.kind !== 'carbs' || e.source === 'pump' || !name || name.length > NAME_MAX) continue;
    const key = fold(name);
    const m = logged.get(key) ?? { name, last: e.at, values: [] };
    if (e.at >= m.last) Object.assign(m, { name, last: e.at });
    m.values.push({ at: e.at, carbs: e.value });
    logged.set(key, m);
  }

  const all = new Map<string, UsualMeal>();
  for (const [key, { name, last, values }] of logged) {
    const times = (c: number) => values.filter((v) => v.carbs === c).length;
    const [best] = [...values].sort((a, b) => times(b.carbs) - times(a.carbs) || b.at.localeCompare(a.at));
    all.set(key, { key, name, last, carbs: best.carbs, count: values.length });
  }
  for (const o of options) {
    const key = fold(o.name);
    const have = all.get(key);
    if (have) all.set(key, { ...have, optionId: o.id, count: Math.max(have.count, o.uses), last: [have.last, o.lastUsed ?? ''].sort()[1] });
    else if (o.uses > 0 && o.carbs > 0) all.set(key, { key, name: o.name, carbs: o.carbs, count: o.uses, last: o.lastUsed ?? '', optionId: o.id });
  }

  const list = [...all.values()];
  const usual = list
    .filter((m) => m.count > 1)
    .sort((a, b) => b.count - a.count || b.last.localeCompare(a.last))
    .slice(0, limits.usual);
  const recent = list
    .filter((m) => !usual.includes(m))
    .sort((a, b) => (a.last < b.last ? 1 : a.last > b.last ? -1 : 0))
    .slice(0, limits.recent);
  return { usual, recent };
}

/** The meals whose name starts like what is being typed (two letters at least). */
export function matchMeals(text: string, meals: readonly UsualMeal[], max = 3): UsualMeal[] {
  const q = fold(text);
  return q.length < 2 ? [] : meals.filter((m) => m.key.startsWith(q)).slice(0, max);
}
