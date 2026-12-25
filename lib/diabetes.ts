// Diabetes log: pure model and maths. Glucose is always mg/dL internally.
// Reminders and statistics only, never dosing advice.

import { isSensorId } from './cgm';

export type Kind = 'glucose' | 'insulin' | 'carbs';
export type InsulinType = 'rapid' | 'basal';
export type Unit = 'mg/dL' | 'mmol/L';
export const TAGS = ['fasting', 'before_meal', 'after_meal', 'bedtime', 'night', 'other'] as const;
export type Tag = (typeof TAGS)[number];

export type Entry = {
  id: string;
  at: string; // ISO
  kind: Kind;
  value: number;
  insulin?: InsulinType;
  tag?: Tag;
  note?: string;
  /** Imported from the pump through CareLink; absent for what was typed in. */
  source?: 'pump';
  /** Delivered by the pump on its own (SmartGuard): auto-correction or auto basal. */
  auto?: boolean;
  /** Long-acting insulin: the day the dose was for, on the clock where it was logged, and that clock's UTC offset (minutes). */
  day?: string;
  off?: number;
};

/**
 * The day of a long-acting dose moved to `at`. One caught up late (its day isn't the day it was
 * logged) stays for that day, unless it is moved before it.
 */
export function movedDoseDay(e: Pick<Entry, 'at' | 'day'>, at: string): string {
  const day = dayKey(at);
  return e.day && e.day !== dayKey(e.at) && day >= e.day ? e.day : day;
}

export type Settings = {
  unit: Unit;
  low: number;
  high: number;
  veryLow: number;
  veryHigh: number;
  rapidName: string;
  basalName: string;
  /** Pens or a pump, when chosen; unset = read from the data (lib/pump.ts). */
  therapy?: 'pens' | 'pump';
  /** Parts of the glucose panel and of the log the person has no use for; unset = hiddenParts' default. */
  hidden?: GlucosePart[];
};

/** What can be left out: on the panel (chart, pump strip, last rapid, the day's basal, totals), and basal in the log. */
export const GLUCOSE_PARTS = ['chart', 'pumpStrip', 'rapid', 'basal', 'totals', 'basalLog'] as const;
export type GlucosePart = (typeof GLUCOSE_PARTS)[number];

/**
 * As chosen; before any choice, a pump gives the basal itself, so it isn't logged by hand (the
 * day's basal then shows only once the pump's data brings some: see GlucosePanel).
 */
export const hiddenParts = (s: Pick<Settings, 'hidden'>, pump: boolean): GlucosePart[] =>
  s.hidden ? s.hidden.filter((p) => (GLUCOSE_PARTS as readonly string[]).includes(p)) : pump ? ['basalLog'] : [];

export const DEFAULT_SETTINGS: Settings = {
  unit: 'mg/dL',
  low: 70,
  high: 180,
  veryLow: 54,
  veryHigh: 250,
  rapidName: '',
  basalName: '',
};

export const MGDL_PER_MMOL = 18.016;
export const RECHECK_MINUTES = 15;
const TREND_WINDOW_MS = 3 * 3600_000;
const DAY_MS = 86_400_000;
/** Two typed readings closer than this are a retest or a typo fix, not a trend. */
const TREND_GAP_MS = 15 * 60_000;
/** Fewer readings than this are counted, not turned into percentages. */
export const MIN_SHARE_READINGS = 10;
/** Sensor readings further apart than this leave a hole. */
export const SENSOR_GAP_MS = 20 * 60_000;

/* ---------- Units ---------- */

/** mg/dL → the number shown in `unit` (mmol/L keeps 1 decimal). */
export function toUnit(mgdl: number, unit: Unit): number {
  return unit === 'mmol/L' ? Math.round((mgdl / MGDL_PER_MMOL) * 10) / 10 : Math.round(mgdl);
}

export function fromUnit(value: number, unit: Unit): number {
  return unit === 'mmol/L' ? value * MGDL_PER_MMOL : value;
}

export function formatGlucose(mgdl: number, unit: Unit): string {
  return unit === 'mmol/L' ? toUnit(mgdl, unit).toFixed(1) : String(toUnit(mgdl, unit));
}

/** Accepts "5,6" and "5.6". Returns undefined for empty or non-numeric text. */
export function parseNumber(text: string): number | undefined {
  const clean = text.trim().replace(',', '.');
  if (!/^(\d+\.?\d*|\.\d+)$/.test(clean)) return undefined;
  return Number(clean);
}

/** Bounds that catch typos (a 1200 glucose, a 300 U dose), in mg/dL, grams, units. */
export function isPlausible(kind: Kind, value: number): boolean {
  if (kind === 'glucose') return value >= 10 && value <= 1000;
  if (kind === 'carbs') return value > 0 && value <= 500;
  return value > 0 && value <= 100;
}

/* ---------- Classification ---------- */

/** Under this, a reading is low (and a low is severe) whatever the person's own thresholds say. */
export const SEVERE_LOW = 54;

export type Range = 'veryLow' | 'low' | 'in' | 'high' | 'veryHigh';

export function classify(mgdl: number, s: Settings): Range {
  // Compare what the user sees, so a reading typed as exactly the target is in range.
  const v = toUnit(mgdl, s.unit);
  if (v < toUnit(s.veryLow, s.unit)) return 'veryLow';
  if (v < toUnit(Math.max(s.low, SEVERE_LOW), s.unit)) return 'low';
  if (v > toUnit(s.veryHigh, s.unit)) return 'veryHigh';
  if (v > toUnit(s.high, s.unit)) return 'high';
  return 'in';
}

export function defaultTag(date: Date): Tag {
  const h = date.getHours() + date.getMinutes() / 60;
  if (h >= 23 || h < 5) return 'night';
  if (h < 9) return 'fasting';
  if (h >= 11 && h < 13) return 'before_meal';
  if (h >= 13 && h < 15.5) return 'after_meal';
  if (h >= 18 && h < 20) return 'before_meal';
  if (h >= 20 && h < 22) return 'after_meal';
  if (h >= 22) return 'bedtime';
  return 'other';
}

/* ---------- Queries ---------- */

const time = (e: Entry) => Date.parse(e.at);
export const newestFirst = (entries: Entry[]) => [...entries].sort((a, b) => time(b) - time(a));

export function latest(entries: Entry[], kind: Kind, insulin?: InsulinType): Entry | undefined {
  return newestFirst(entries).find((e) => e.kind === kind && (!insulin || e.insulin === insulin));
}

export const PUMP_MATCH_MS = 15 * 60_000;

/**
 * The pump entry that what is being typed may repeat: same kind (and insulin type),
 * within 15 minutes of `at`, closest first. What the pump delivered on its own never counts.
 */
export function pumpMatch(entries: Entry[], kind: Kind, at: number, insulin?: InsulinType): Entry | undefined {
  const gap = (e: Entry) => Math.abs(time(e) - at);
  return entries
    .filter((e) => e.source === 'pump' && !e.auto && e.kind === kind && (!insulin || e.insulin === insulin) && gap(e) <= PUMP_MATCH_MS)
    .sort((a, b) => gap(a) - gap(b))[0];
}

export type Trend = 'upFast' | 'up' | 'flat' | 'down' | 'downFast';

/** Compared with the previous reading, if it is 15 minutes to 3 hours older. */
export function trend(entries: Entry[], current: Entry): Trend | null {
  const at = time(current);
  const prev = newestFirst(entries).find(
    (e) => e.kind === 'glucose' && e.id !== current.id && time(e) < at && at - time(e) <= TREND_WINDOW_MS,
  );
  if (!prev || at - time(prev) < TREND_GAP_MS) return null;
  const d = current.value - prev.value;
  if (d >= 50) return 'upFast';
  if (d >= 15) return 'up';
  if (d <= -50) return 'downFast';
  if (d <= -15) return 'down';
  return 'flat';
}

/** Local calendar day, YYYY-MM-DD. */
export function dayKey(date: Date | string): string {
  const d = new Date(date);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export type DaySummary = {
  rapid: number;
  basal: number;
  carbs: number;
  count: number;
  avg?: number;
  min?: number;
  max?: number;
  /** The parts of `rapid` and `basal` the pump delivered on its own, when there are any. */
  autoRapid?: number;
  autoBasal?: number;
};

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const round1 = (n: number) => Math.round(n * 10) / 10;

export function summarize(entries: Entry[]): DaySummary {
  const values = (f: (e: Entry) => boolean) => entries.filter(f).map((e) => e.value);
  const g = values((e) => e.kind === 'glucose');
  const autoRapid = round1(sum(values((e) => !!e.auto && e.kind === 'insulin' && e.insulin !== 'basal')));
  const autoBasal = round1(sum(values((e) => !!e.auto && e.kind === 'insulin' && e.insulin === 'basal')));
  return {
    ...(autoRapid ? { autoRapid } : {}),
    ...(autoBasal ? { autoBasal } : {}),
    rapid: round1(sum(values((e) => e.kind === 'insulin' && e.insulin !== 'basal'))),
    basal: round1(sum(values((e) => e.kind === 'insulin' && e.insulin === 'basal'))),
    carbs: round1(sum(values((e) => e.kind === 'carbs'))),
    count: g.length,
    ...(g.length ? { avg: sum(g) / g.length, min: Math.min(...g), max: Math.max(...g) } : {}),
  };
}

export function groupByDay(entries: Entry[]): { day: string; entries: Entry[]; summary: DaySummary }[] {
  const days = new Map<string, Entry[]>();
  for (const e of newestFirst(entries)) {
    const key = dayKey(e.at);
    days.set(key, [...(days.get(key) ?? []), e]);
  }
  return [...days].map(([day, list]) => ({ day, entries: list, summary: summarize(list) }));
}

/**
 * GMI and variability mean something with a sensor only: what 14 days worn 70 % of the
 * time give (the international consensus on time in range). `times` of its readings, oldest first.
 */
export function enoughForGmi(times: number[]): boolean {
  let covered = 0;
  for (let i = 1; i < times.length; i++) if (times[i] - times[i - 1] <= SENSOR_GAP_MS) covered += times[i] - times[i - 1];
  return covered >= 0.7 * 14 * DAY_MS;
}

export type Stats = {
  count: number;
  avg?: number;
  /** From the sensor readings, when there are enough of them (enoughForGmi). */
  gmi?: number;
  /** Calendar days with a reading. */
  days: number;
  below: number; // % of readings
  inRange: number;
  above: number;
  hypos: number;
  perDay: number;
};

export const gmi = (meanMgdl: number) => 3.31 + 0.02392 * meanMgdl;

export type DayRange = { day: string; count: number; below: number; inRange: number; above: number };

/** How many readings were under, in and over the target, for each of the last `days` calendar days, oldest first. */
export function dayRanges(entries: Entry[], days: number, s: Settings, now = new Date()): DayRange[] {
  const out = Array.from({ length: days }, (_, i): DayRange => ({ day: dayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - (days - 1 - i), 12)), count: 0, below: 0, inRange: 0, above: 0 }));
  const byDay = new Map(out.map((d) => [d.day, d]));
  for (const e of entries) {
    const d = e.kind === 'glucose' && byDay.get(dayKey(e.at));
    if (!d) continue;
    const r = classify(e.value, s);
    d.count++;
    if (r === 'in') d.inRange++;
    else if (r === 'high' || r === 'veryHigh') d.above++;
    else d.below++;
  }
  return out;
}

/** Glucose statistics over the last `days` calendar days, today included. */
export function stats(entries: Entry[], days: number, s: Settings, now = new Date()): Stats {
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (days - 1)).getTime();
  const g = entries.filter((e) => e.kind === 'glucose' && time(e) >= start && time(e) <= now.getTime() + DAY_MS);
  const n = g.length;
  if (!n) return { count: 0, days: 0, below: 0, inRange: 0, above: 0, hypos: 0, perDay: 0 };
  const ranges = g.map((e) => classify(e.value, s));
  const hypos = ranges.filter((r) => r === 'low' || r === 'veryLow').length;
  const highs = ranges.filter((r) => r === 'high' || r === 'veryHigh').length;
  const avg = sum(g.map((e) => e.value)) / n;
  const below = Math.round((hypos / n) * 100);
  const above = Math.round((highs / n) * 100);
  const sensor = g.filter((e) => isSensorId(e.id)).sort((a, b) => time(a) - time(b));
  const estimate = enoughForGmi(sensor.map(time)) ? round1(gmi(sum(sensor.map((e) => e.value)) / sensor.length)) : undefined;
  return { count: n, avg, gmi: estimate, days: new Set(g.map((e) => dayKey(e.at))).size, below, above, inRange: Math.max(0, 100 - below - above), hypos, perDay: round1(n / days) };
}

/* ---------- Export ---------- */

function csvCell(value: string | number): string {
  let s = String(value);
  // A spreadsheet would run a note starting with = + - @ as a formula.
  if (typeof value === 'string' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(entries: Entry[], s: Settings): string {
  const rows = [...newestFirst(entries)].reverse().map((e) => {
    const d = new Date(e.at);
    const hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    const name = e.insulin === 'basal' ? s.basalName : e.insulin === 'rapid' ? s.rapidName : '';
    return [
      dayKey(d),
      hm,
      e.kind,
      e.kind === 'glucose' ? formatGlucose(e.value, s.unit) : e.value,
      e.kind === 'glucose' ? s.unit : e.kind === 'carbs' ? 'g' : 'U',
      e.insulin ?? '',
      name,
      e.tag ?? '',
      e.note ?? '',
    ];
  });
  const header = ['date', 'time', 'kind', 'value', 'unit', 'insulin', 'insulin_name', 'tag', 'note'];
  return [header, ...rows].map((r) => r.map(csvCell).join(',')).join('\n') + '\n';
}
