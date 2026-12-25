// The glucose report clinics know (ambulatory glucose profile): time in the international
// ranges, the 24-hour curve with its percentiles, and one small profile a day.
// It describes what was measured and concludes nothing. Pure, no I/O.

import { classify, dayKey, enoughForGmi, type Entry, gmi, SENSOR_GAP_MS, type Range, type Unit } from './diabetes';
import { isSensorId } from './cgm';

/** The report's own ranges, the same for everybody, whatever targets the person set in the app (mg/dL). */
export const REF = { veryLow: 54, low: 70, high: 180, veryHigh: 250 } as const;
export const RANGES: Range[] = ['veryHigh', 'high', 'in', 'low', 'veryLow'];
export const BIN_MIN = 30;
/** Less than this and the figures are called partial: 14 days, 70 % of the time. */
export const GOOD_DAYS = 14;
export const GOOD_COVERAGE = 70;

const MIN = 60_000;
const DAY = 86_400_000;
/** Readings further apart than this leave a hole: FreeStyle gives one every 15 minutes, others every 5. */
const GAP = SENSOR_GAP_MS;
const MIN_PER_BIN = 5;
const MIN_DAYS_PER_BIN = 3;

export type Bin = { m: number; p5: number; p25: number; p50: number; p75: number; p95: number } | null;
export type DayProfile = { day: string; points: { m: number; v: number }[] };
export type Agp = {
  /** 'sensor' when there are sensor readings; else the ones typed in, without a curve or a coverage. */
  source: 'sensor' | 'manual';
  days: number;
  count: number;
  avg: number;
  /** Null without enough sensor data (lib/diabetes.ts enoughForGmi). */
  gmi: number | null;
  /** Standard deviation over the mean, in %; null like `gmi`. */
  cv: number | null;
  /** Share of readings per range, in %, not rounded. */
  ranges: Record<Range, number>;
  /** Share of the period with sensor readings, in %. */
  coverage: number | null;
  /** Times under 70 mg/dL for 15 minutes or more. */
  lows: number | null;
  partial: boolean;
  /** One point every BIN_MIN minutes from 0:00 to 24:00; null where there is too little. */
  curve: Bin[];
  /** Every day of the period, oldest first, even empty. */
  profiles: DayProfile[];
};

/** The value under which `p` % of the sorted list lies, between two neighbours if need be. */
export function percentile(sorted: number[], p: number): number {
  const i = ((sorted.length - 1) * p) / 100;
  const lo = Math.floor(i);
  return sorted[lo] + (sorted[Math.min(lo + 1, sorted.length - 1)] - sorted[lo]) * (i - lo);
}

const minuteOf = (t: number) => {
  const d = new Date(t);
  return d.getHours() * 60 + d.getMinutes();
};

type P = { t: number; v: number };

function curveOf(list: P[]): Bin[] {
  const n = 1440 / BIN_MIN;
  const bins = Array.from({ length: n }, () => ({ v: [] as number[], days: new Set<string>() }));
  for (const { t, v } of list) {
    const m = minuteOf(t);
    const day = dayKey(new Date(t));
    // Each reading counts for the two nearest points, so the curve doesn't jump from one to the next.
    for (const i of [Math.floor(m / BIN_MIN), Math.floor(m / BIN_MIN) + 1]) {
      const b = bins[i % n];
      b.v.push(v);
      b.days.add(day);
    }
  }
  const at = (i: number, m: number): Bin => {
    const { v, days } = bins[i];
    if (v.length < MIN_PER_BIN || days.size < MIN_DAYS_PER_BIN) return null;
    const s = [...v].sort((a, b) => a - b);
    return { m, p5: percentile(s, 5), p25: percentile(s, 25), p50: percentile(s, 50), p75: percentile(s, 75), p95: percentile(s, 95) };
  };
  return [...bins.map((_, i) => at(i, i * BIN_MIN)), at(0, 1440)];
}

/** Low spells: under 70 for 15 minutes or more; one ends after 15 minutes back above, or a hole in the data. */
export function lowSpells(list: P[]): number {
  let n = 0;
  let from: number | null = null;
  let lastLow = 0;
  let prev = 0;
  let counted = false;
  for (const { t, v } of list) {
    if (from !== null && (t - prev > GAP || (v >= REF.low && t - lastLow >= 15 * MIN))) from = null;
    prev = t;
    if (v >= REF.low) continue;
    if (from === null) {
      from = t;
      counted = false;
    }
    lastLow = t;
    if (!counted && t - from >= 15 * MIN) {
      n++;
      counted = true;
    }
  }
  return n;
}

export function agp(entries: Entry[], days: number, unit: Unit, now: number): Agp | null {
  const d = new Date(now);
  const start = new Date(d.getFullYear(), d.getMonth(), d.getDate() - (days - 1)).getTime();
  const all = entries.filter((e) => e.kind === 'glucose' && Number.isFinite(e.value)).map((e) => ({ t: Date.parse(e.at), v: e.value, sensor: isSensorId(e.id) })).filter((e) => e.t >= start && e.t <= now);
  const sensor = all.filter((e) => e.sensor);
  const source = sensor.length ? 'sensor' : 'manual';
  const list = (sensor.length ? sensor : all).sort((a, b) => a.t - b.t);
  if (!list.length) return null;

  const avg = list.reduce((s, e) => s + e.v, 0) / list.length;
  const sd = Math.sqrt(list.reduce((s, e) => s + (e.v - avg) ** 2, 0) / Math.max(1, list.length - 1));
  const ranges: Record<Range, number> = { veryLow: 0, low: 0, in: 0, high: 0, veryHigh: 0 };
  for (const e of list) ranges[classify(e.v, { ...REF, unit, rapidName: '', basalName: '' })] += 100 / list.length;

  let covered = 0;
  for (let i = 1; i < list.length; i++) {
    const gap = list[i].t - list[i - 1].t;
    if (gap <= GAP) covered += gap;
  }
  const coverage = source === 'sensor' ? Math.min(100, (covered / (now - start)) * 100) : null;

  const enough = source === 'sensor' && enoughForGmi(list.map((e) => e.t));

  const byDay = new Map<string, DayProfile>();
  for (let i = 0; i < days; i++) {
    const day = dayKey(new Date(d.getFullYear(), d.getMonth(), d.getDate() - (days - 1) + i, 12));
    byDay.set(day, { day, points: [] });
  }
  for (const e of list) byDay.get(dayKey(new Date(e.t)))?.points.push({ m: minuteOf(e.t), v: e.v });

  return {
    source,
    days,
    count: list.length,
    avg,
    gmi: enough ? gmi(avg) : null,
    cv: enough ? (sd / avg) * 100 : null,
    ranges,
    coverage,
    lows: source === 'sensor' ? lowSpells(list) : null,
    partial: source === 'manual' || days < GOOD_DAYS || (coverage ?? 0) < GOOD_COVERAGE,
    curve: source === 'sensor' ? curveOf(list) : [],
    profiles: [...byDay.values()],
  };
}

/** Whole percentages that add up to 100. */
export function wholePercents(r: Record<Range, number>): Record<Range, number> {
  const out = Object.fromEntries(RANGES.map((k) => [k, Math.floor(r[k] + 1e-9)])) as Record<Range, number>;
  const left = 100 - RANGES.reduce((s, k) => s + out[k], 0);
  for (const k of [...RANGES].sort((a, b) => r[b] - Math.floor(r[b] + 1e-9) - (r[a] - Math.floor(r[a] + 1e-9))).slice(0, Math.max(0, left))) out[k]++;
  return out;
}

/** Stretches of the curve without a hole. */
export function runs(curve: Bin[]): NonNullable<Bin>[][] {
  const out: NonNullable<Bin>[][] = [];
  let open = false;
  for (const b of curve) {
    if (!b) open = false;
    else if (open) out[out.length - 1].push(b);
    else {
      out.push([b]);
      open = true;
    }
  }
  return out;
}

/** The charts' scale: 40 to 350 mg/dL, anything beyond is drawn on the edge. */
export const SCALE = { min: 40, max: 350 } as const;
/** 0 at the bottom of a chart, 1 at the top. */
export const level = (v: number) => (Math.min(SCALE.max, Math.max(SCALE.min, v)) - SCALE.min) / (SCALE.max - SCALE.min);
