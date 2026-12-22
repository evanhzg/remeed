// Sick days and trips. remeed counts and reminds; it never says what to take or how much.
// A trip: its dates and the destination's time zone, a packing list worked out from the
// stock (daily use × days × a margin), and the timed reminders shown in both time zones.
// A sick day: check reminders every few hours while awake, a checklist, and the person's
// own plan, written with their team. Pure, no I/O, unit-tested; storage in modesStore.ts.

import type { Entry } from './diabetes';
import { dayOf, resolveItem } from './itemTypes';
import { effectiveUsage, type Item } from './predict';

export type Trip = { id: string; name: string; from: string; to: string; tz?: string; margin: number };
export type Sick = { since: string; every: number };
/** `plan`: the person's own sick-day plan, written ahead of time, kept when no sick day is on. */
export type Modes = { sick?: Sick; plan?: string; trips: Trip[] };

export const MARGINS = [1.5, 2, 3] as const;
export const EVERY_HOURS = [2, 3, 4] as const;
/** Check reminders between these hours. */
export const DAY_START = 8;
export const DAY_END = 22;
const MAX_TRIPS = 20;

const isDay = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));
export const validZone = (tz: unknown): tz is string => {
  if (typeof tz !== 'string' || !tz || tz.length > 64) return false;
  try {
    new Intl.DateTimeFormat('en', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
};

/** The synced record (settings/modes), or null when it isn't one. */
export function cleanModes(v: unknown): Modes | null {
  if (!v || typeof v !== 'object') return null;
  const r = v as Partial<Modes>;
  const s = r.sick as Partial<Sick> | undefined;
  const sick: Sick | undefined =
    s && isDay(s.since) ? { since: s.since, every: EVERY_HOURS.includes(s.every as 2) ? (s.every as number) : 3 } : undefined;
  const plan = typeof r.plan === 'string' && r.plan.trim() ? r.plan.slice(0, 2000) : undefined;
  const trips: Trip[] = [];
  for (const t of (Array.isArray(r.trips) ? r.trips : []).slice(0, MAX_TRIPS) as Partial<Trip>[]) {
    if (!t || typeof t.id !== 'string' || !t.id || t.id.length > 64 || !isDay(t.from) || !isDay(t.to) || t.to < t.from) continue;
    trips.push({ id: t.id, name: typeof t.name === 'string' ? t.name.slice(0, 80) : '', from: t.from, to: t.to, ...(validZone(t.tz) ? { tz: t.tz } : {}), margin: MARGINS.includes(t.margin as 2) ? (t.margin as number) : 2 });
  }
  return { ...(sick ? { sick } : {}), ...(plan ? { plan } : {}), trips };
}

/** Days of a trip, both ends counted. */
export const tripDays = (t: Pick<Trip, 'from' | 'to'>) => Math.round((Date.parse(`${t.to}T12:00:00Z`) - Date.parse(`${t.from}T12:00:00Z`)) / 86_400_000) + 1;

/** The trip under way or the next one, ending today or later. */
export function currentTrip(trips: Trip[], today: string): Trip | undefined {
  return trips.filter((t) => t.to >= today).sort((a, b) => a.from.localeCompare(b.from))[0];
}

export type PackRow = { itemId: string; need: number; have: number; missing: number };
/** What each stock item with a known pace needs for the trip, with the margin, and what is missing. */
export function packing(items: Item[], entries: Entry[], days: number, margin: number, now: number): PackRow[] {
  const rows: PackRow[] = [];
  for (const item of items) {
    const usage = effectiveUsage(resolveItem(item, entries, now));
    if (!usage) continue;
    const need = Math.max(1, Math.ceil(usage * days * margin - 1e-9));
    rows.push({ itemId: item.id, need, have: item.qty, missing: Math.max(0, need - item.qty) });
  }
  return rows.sort((a, b) => b.missing - a.missing);
}

/** The check times of a sick day: every `every` hours from DAY_START to DAY_END. */
export function sickTimes(every: number): string[] {
  const out: string[] = [];
  for (let h = DAY_START; h <= DAY_END; h += every) out.push(`${String(h).padStart(2, '0')}:00`);
  return out;
}

/** The checks to put in place now, each with its first day: a time already past waits for tomorrow, it never rings at once. */
export function sickPlan(every: number, now: number): { time: string; day: string }[] {
  const d = new Date(now);
  const clock = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  const today = dayOf(now);
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() + 1);
  const tomorrow = dayOf(d.getTime());
  return sickTimes(every).map((time) => ({ time, day: time > clock ? today : tomorrow }));
}

/** Minutes east of UTC of a time zone at a moment. */
export function zoneOffset(tz: string, at: number): number {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(at);
  const n = (k: string) => Number(parts.find((p) => p.type === k)?.value);
  return Math.round((Date.UTC(n('year'), n('month') - 1, n('day'), n('hour'), n('minute')) - Math.floor(at / 60_000) * 60_000) / 60_000);
}

/** 'HH:mm' at home, as it reads in `tz` on that day; and how many days it moves (−1, 0, +1). */
export function shiftTime(hm: string, day: string, home: string, tz: string): { time: string; dayShift: number } {
  const [h, m] = hm.split(':').map(Number);
  const noon = Date.parse(`${day}T12:00:00Z`);
  const diff = zoneOffset(tz, noon) - zoneOffset(home, noon);
  const total = h * 60 + m + diff;
  const dayShift = Math.floor(total / 1440);
  const mins = ((total % 1440) + 1440) % 1440;
  return { time: `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`, dayShift };
}
