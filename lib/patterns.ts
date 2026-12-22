// Links seen in the person's own data, day by day: describe, never explain or advise.
// Each pattern splits the days in two (short nights and the others, say) and compares
// another measure between the two groups. How sure it is comes from the gap measured
// against how much days vary (Cohen's d) and from the number of days in each group.
// Pure, no I/O, unit-tested.

import { REF } from './agp';
import type { Check } from './care';
import { isSensorId } from './cgm';
import { dayKey, type Entry } from './diabetes';

export const WINDOW_DAYS = 90;
/** Days with both measures before anything is said, and in each group. */
export const MIN_DAYS = 14;
export const MIN_GROUP = 5;
/** A day of sensor readings counts for time in range when it covers this many hours. */
export const TIR_HOURS = 16;
/** A headache day: 4/10 or more. */
export const HEADACHE_DAY = 4;

export type Metric = 'sleep' | 'mood' | 'energy' | 'pain' | 'headache' | 'tir' | 'meals';
export type Level = 'clear' | 'likely' | 'weak' | 'none';

/** One value per day for each measure. */
export type Days = Partial<Record<Metric, Map<string, number>>>;

type PairDef = { id: string; x: Metric; y: Metric; split: 'median' | number };
/** What is compared. `split`: the threshold on x, or the person's own median. */
export const PAIRS: PairDef[] = [
  { id: 'sleep-tir', x: 'sleep', y: 'tir', split: 'median' },
  { id: 'tir-mood', x: 'tir', y: 'mood', split: 70 },
  { id: 'sleep-headache', x: 'sleep', y: 'headache', split: 'median' },
  { id: 'meals-headache', x: 'meals', y: 'headache', split: 'median' },
  { id: 'sleep-mood', x: 'sleep', y: 'mood', split: 'median' },
  { id: 'sleep-energy', x: 'sleep', y: 'energy', split: 'median' },
  { id: 'sleep-pain', x: 'sleep', y: 'pain', split: 'median' },
];

export type Group = { days: number; avg: number };
export type Pattern = {
  id: string;
  x: Metric;
  y: Metric;
  /** Days under the threshold, and the others. */
  low: Group;
  high: Group;
  threshold: number;
  days: number;
  /** Cohen's d, signed: high minus low. */
  d: number;
  level: Level;
};

const mean = (v: number[]) => v.reduce((s, x) => s + x, 0) / v.length;
const variance = (v: number[], m: number) => v.reduce((s, x) => s + (x - m) ** 2, 0) / Math.max(1, v.length - 1);

/** How sure, from the size of the gap and the smaller group. */
export function levelOf(d: number, smaller: number): Level {
  const a = Math.abs(d);
  if (a >= 0.8 && smaller >= 8) return 'clear';
  if (a >= 0.5 && smaller >= 6) return 'likely';
  if (a >= 0.3) return 'weak';
  return 'none';
}

/** The median, to the nearest half: "nights under 6.5 h". */
function medianSplit(values: number[]): number {
  const s = [...values].sort((a, b) => a - b);
  const m = s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
  return Math.round(m * 2) / 2;
}

/** One pair, or null while there aren't enough days. */
export function compare(days: Days, def: PairDef): Pattern | null {
  const xs = days[def.x];
  const ys = days[def.y];
  if (!xs || !ys) return null;
  const both = [...xs.keys()].filter((k) => ys.has(k));
  if (both.length < MIN_DAYS) return null;
  const threshold = def.split === 'median' ? medianSplit(both.map((k) => xs.get(k)!)) : def.split;
  const low = both.filter((k) => xs.get(k)! < threshold).map((k) => ys.get(k)!);
  const high = both.filter((k) => xs.get(k)! >= threshold).map((k) => ys.get(k)!);
  if (low.length < MIN_GROUP || high.length < MIN_GROUP) return null;
  const [ml, mh] = [mean(low), mean(high)];
  const pooled = Math.sqrt(((low.length - 1) * variance(low, ml) + (high.length - 1) * variance(high, mh)) / (low.length + high.length - 2));
  const d = pooled > 0 ? (mh - ml) / pooled : 0;
  return { id: def.id, x: def.x, y: def.y, low: { days: low.length, avg: ml }, high: { days: high.length, avg: mh }, threshold, days: both.length, d, level: levelOf(d, Math.min(low.length, high.length)) };
}

const ORDER: Record<Level, number> = { clear: 0, likely: 1, weak: 2, none: 3 };
/** Every pair with enough days, the surest first. */
export function patterns(days: Days): Pattern[] {
  return PAIRS.map((p) => compare(days, p))
    .filter((p): p is Pattern => !!p)
    .sort((a, b) => ORDER[a.level] - ORDER[b.level] || Math.abs(b.d) - Math.abs(a.d));
}

/**
 * The daily values, over the last WINDOW_DAYS. Check-ins: the night's sleep as last told
 * that day, mood, energy and pain averaged, a headache day (100) or not (0). Glucose:
 * the share of sensor readings in 70–180 on days well covered. Meals: carb entries.
 */
export function dailyValues(checks: Check[], entries: Entry[], now: number): Days {
  const since = now - WINDOW_DAYS * 86_400_000;
  const per = new Map<Metric, Map<string, number[]>>();
  const push = (m: Metric, day: string, v: number) => {
    const byDay = per.get(m) ?? new Map<string, number[]>();
    byDay.set(day, [...(byDay.get(day) ?? []), v]);
    per.set(m, byDay);
  };
  for (const c of [...checks].sort((a, b) => a.at.localeCompare(b.at))) {
    const t = Date.parse(c.at);
    if (!(t >= since && t <= now)) continue;
    const day = dayKey(new Date(t));
    for (const m of ['sleep', 'mood', 'energy', 'pain'] as const) if (Number.isFinite(c.values[m])) push(m, day, c.values[m]);
    if (Number.isFinite(c.values.headache)) push('headache', day, c.values.headache >= HEADACHE_DAY ? 100 : 0);
  }
  const out: Days = {};
  for (const [m, byDay] of per) {
    const take = m === 'sleep' ? (v: number[]) => v[v.length - 1] : m === 'headache' ? (v: number[]) => Math.max(...v) : mean;
    out[m] = new Map([...byDay].map(([k, v]) => [k, take(v)]));
  }

  const recent = entries.filter((e) => {
    const t = Date.parse(e.at);
    return t >= since && t <= now && Number.isFinite(e.value);
  });
  const meals = new Map<string, number>();
  for (const e of recent) if (e.kind === 'carbs' && e.value > 0) meals.set(dayKey(e.at), (meals.get(dayKey(e.at)) ?? 0) + 1);
  if (meals.size) out.meals = meals;

  const sensor = recent.filter((e) => e.kind === 'glucose' && isSensorId(e.id)).map((e) => ({ t: Date.parse(e.at), v: e.value })).sort((a, b) => a.t - b.t);
  const byDay = new Map<string, { t: number; v: number }[]>();
  for (const r of sensor) {
    const k = dayKey(new Date(r.t));
    byDay.set(k, [...(byDay.get(k) ?? []), r]);
  }
  const tir = new Map<string, number>();
  for (const [k, list] of byDay) {
    let covered = 0;
    for (let i = 1; i < list.length; i++) covered += Math.min(list[i].t - list[i - 1].t, 20 * 60_000);
    if (covered < TIR_HOURS * 3_600_000) continue;
    tir.set(k, (list.filter((r) => r.v >= REF.low && r.v <= REF.high).length / list.length) * 100);
  }
  if (tir.size) out.tir = tir;
  return out;
}
