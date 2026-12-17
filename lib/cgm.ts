// Sensor readings that come from CareLink (store 'cgm', written by the
// carelink function). Pure helpers; the store is lib/cgmStore.ts.
import type { Entry, Trend } from './diabetes';

export type Reading = { id: string; at: string; value: number };

/** A reading written by the server from a sensor account (CareLink, Dexcom or FreeStyle), not typed by hand. */
export const isSensorId = (id: string) => id.startsWith('cl-');

/** How long the phone keeps sensor readings (the server keeps them all). */
export const KEEP_DAYS = 30;
const DAY_MS = 86_400_000;

/** Adds or replaces readings by id, drops old ones, keeps them oldest first. */
export function mergeReadings(list: Reading[], incoming: Reading[], now: number): Reading[] {
  if (!incoming.length && !list.length) return list;
  const from = now - KEEP_DAYS * DAY_MS;
  const byId = new Map(list.map((r) => [r.id, r]));
  for (const r of incoming) byId.set(r.id, r);
  return [...byId.values()].filter((r) => Date.parse(r.at) >= from).sort((a, b) => a.at.localeCompare(b.at));
}

/** Readings as glucose log entries, for charts and statistics. */
export function toEntries(readings: Reading[]): Entry[] {
  return readings.map((r) => ({ id: r.id, at: r.at, kind: 'glucose', value: r.value }));
}

/** Manual entries plus sensor readings, newest first; a fingerstick stays as typed. */
export function withReadings(entries: Entry[], readings: Reading[]): Entry[] {
  if (!readings.length) return entries;
  return [...entries, ...toEntries(readings)].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}

/**
 * Sensor trend from the rate of change over about 15 minutes (mg/dL per minute),
 * the way CGM arrows work: ≥2 fast, ≥1 rising, under 1 steady.
 */
export function cgmTrend(readings: Reading[], at?: string): Trend | null {
  const i = at ? readings.findIndex((r) => r.at === at) : readings.length - 1;
  const last = readings[i];
  if (!last) return null;
  const t = Date.parse(last.at);
  const prev = [...readings.slice(0, i)].reverse().find((r) => t - Date.parse(r.at) >= 10 * 60_000);
  if (!prev || t - Date.parse(prev.at) > 25 * 60_000) return null;
  const rate = (last.value - prev.value) / ((t - Date.parse(prev.at)) / 60_000);
  if (rate >= 2) return 'upFast';
  if (rate >= 1) return 'up';
  if (rate <= -2) return 'downFast';
  if (rate <= -1) return 'down';
  return 'flat';
}

/** A sensor's usual warm-up (Guardian 4, Simplera): 2 hours. */
const WARMUP_MS = 2 * 3_600_000;

/**
 * The warm-up to show: since when, and when the first reading is expected (none
 * once that time has passed). Null when there is none, when a reading came since,
 * or when it started so long ago that something else is wrong.
 */
export function warmup(since: string | undefined, readings: Reading[], now: number): { since: string; until?: string } | null {
  if (!since) return null;
  const from = Date.parse(since);
  const last = readings[readings.length - 1];
  if (Number.isNaN(from) || now - from > 2 * WARMUP_MS || (last && Date.parse(last.at) > from)) return null;
  const until = from + WARMUP_MS;
  return { since, until: until > now ? new Date(until).toISOString() : undefined };
}
