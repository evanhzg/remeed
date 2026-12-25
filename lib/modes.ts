// Sick days and trips. remeed counts and reminds; it never says what to take or how much.
// A trip: its dates and the destination's time zone, a packing list worked out from the
// stock (daily use × days × a margin), and the timed reminders shown in both time zones.
// A sick day: check reminders every few hours while awake, the checks noted, and the person's
// own plan, written with their team. Ended sick days are kept a while for the doctor. Pure, no I/O, unit-tested; storage in modesStore.ts.

import { type Entry, isPlausible } from './diabetes';
import { dayOf, resolveItem } from './itemTypes';
import { effectiveUsage, type Item, type StockMove } from './predict';

export type Trip = { id: string; name: string; from: string; to: string; tz?: string; margin: number };
/** One check of a sick day: only what was noted. */
export type SickCheck = {
  id: string;
  /** Epoch ms. */
  at: number;
  /** mg/dL, as in the diabetes log. */
  glucose?: number;
  /** The diabetes log entry made from `glucose`: deleting the check deletes it too. */
  entryId?: string;
  /** mmol/L */
  ketones?: number;
  /** °C */
  temp?: number;
  drank?: boolean;
  vomit?: boolean;
  /** 1 very low to 5 very good. */
  feel?: number;
  note?: string;
};
export type Sick = { since: string; every: number; checks?: SickCheck[] };
export type PastSick = { from: string; to: string; every: number; checks: SickCheck[] };
/** `plan`: the person's own sick-day plan, written ahead of time, kept when no sick day is on. `past`: oldest first. */
export type Modes = { sick?: Sick; plan?: string; trips: Trip[]; past?: PastSick[] };

export const MARGINS = [1.5, 2, 3] as const;
export const EVERY_HOURS = [2, 3, 4] as const;
/** Check reminders between these hours. */
export const DAY_START = 8;
export const DAY_END = 22;
const MAX_TRIPS = 20;
export const MAX_PAST = 10;
export const MAX_CHECKS = 200;
export const MAX_NOTE = 300;
/** A synced record is refused from 65 536 bytes of jsonb (about 1.5 × its JSON text): stay well under. */
export const MAX_RECORD = 36_000;
export const KETONES = { min: 0, max: 20 } as const;
export const TEMP = { min: 30, max: 45 } as const;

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

const within = (v: unknown, min: number, max: number): v is number => typeof v === 'number' && v >= min && v <= max;
const shortId = (v: unknown): v is string => typeof v === 'string' && !!v && v.length <= 64;
/** Cut between characters, never inside an emoji: the server refuses half of one. */
export const cutNote = (s: string) => Array.from(s).slice(0, MAX_NOTE).join('');

function cleanCheck(v: unknown): SickCheck | null {
  const c = v as Partial<SickCheck> | null;
  if (!c || !shortId(c.id) || !within(c.at, 1, 8.64e15)) return null;
  return {
    id: c.id,
    at: c.at,
    ...(typeof c.glucose === 'number' && isPlausible('glucose', c.glucose) ? { glucose: c.glucose } : {}),
    ...(shortId(c.entryId) ? { entryId: c.entryId } : {}),
    ...(within(c.ketones, KETONES.min, KETONES.max) ? { ketones: c.ketones } : {}),
    ...(within(c.temp, TEMP.min, TEMP.max) ? { temp: c.temp } : {}),
    ...(c.drank === true ? { drank: true } : {}),
    ...(c.vomit === true ? { vomit: true } : {}),
    ...(within(c.feel, 1, 5) && Number.isInteger(c.feel) ? { feel: c.feel } : {}),
    ...(typeof c.note === 'string' && c.note.trim() ? { note: cutNote(c.note) } : {}),
  };
}

/** Oldest first, the newest MAX_CHECKS. */
const cleanChecks = (v: unknown): SickCheck[] =>
  (Array.isArray(v) ? v : [])
    .map(cleanCheck)
    .filter((c): c is SickCheck => !!c)
    .sort((a, b) => a.at - b.at)
    .slice(-MAX_CHECKS);

const everyOf = (v: unknown) => (EVERY_HOURS.includes(v as 2) ? (v as number) : 3);

/** UTF-8 bytes of the record's JSON text. */
export function recordSize(v: unknown): number {
  let n = 0;
  for (const ch of JSON.stringify(v)) {
    const c = ch.codePointAt(0)!;
    n += c < 0x80 ? 1 : c < 0x800 ? 2 : c < 0x10000 ? 3 : 4;
  }
  return n;
}

/** Makes the record small enough to sync: the oldest ended sick days go first, then the oldest checks under way. Never the plan or the trips. */
export function fitModes(m: Modes): Modes {
  let out = m;
  while (recordSize(out) > MAX_RECORD) {
    if (out.past?.length) {
      const { past, ...rest } = out;
      out = past.length > 1 ? { ...rest, past: past.slice(1) } : rest;
    } else if (out.sick?.checks?.length) {
      out = { ...out, sick: { ...out.sick, checks: out.sick.checks.slice(1) } };
    } else break;
  }
  return out;
}

/** The synced record (settings/modes), or null when it isn't one. */
export function cleanModes(v: unknown): Modes | null {
  if (!v || typeof v !== 'object') return null;
  const r = v as Partial<Modes>;
  const s = r.sick as Partial<Sick> | undefined;
  const checks = cleanChecks(s?.checks);
  const sick: Sick | undefined = s && isDay(s.since) ? { since: s.since, every: everyOf(s.every), ...(checks.length ? { checks } : {}) } : undefined;
  const past: PastSick[] = [];
  for (const p of (Array.isArray(r.past) ? r.past : []) as Partial<PastSick>[]) {
    if (!p || !isDay(p.from) || !isDay(p.to) || p.to < p.from) continue;
    past.push({ from: p.from, to: p.to, every: everyOf(p.every), checks: cleanChecks(p.checks) });
  }
  const plan = typeof r.plan === 'string' && r.plan.trim() ? r.plan.slice(0, 2000) : undefined;
  const trips: Trip[] = [];
  for (const t of (Array.isArray(r.trips) ? r.trips : []).slice(0, MAX_TRIPS) as Partial<Trip>[]) {
    if (!t || typeof t.id !== 'string' || !t.id || t.id.length > 64 || !isDay(t.from) || !isDay(t.to) || t.to < t.from) continue;
    trips.push({ id: t.id, name: typeof t.name === 'string' ? t.name.slice(0, 80) : '', from: t.from, to: t.to, ...(validZone(t.tz) ? { tz: t.tz } : {}), margin: MARGINS.includes(t.margin as 2) ? (t.margin as number) : 2 });
  }
  return fitModes({ ...(sick ? { sick } : {}), ...(plan ? { plan } : {}), trips, ...(past.length ? { past: past.slice(-MAX_PAST) } : {}) });
}

/** Days of a trip, both ends counted. */
export const tripDays = (t: Pick<Trip, 'from' | 'to'>) => Math.round((Date.parse(`${t.to}T12:00:00Z`) - Date.parse(`${t.from}T12:00:00Z`)) / 86_400_000) + 1;

/** The trip under way or the next one, ending today or later. */
export function currentTrip(trips: Trip[], today: string): Trip | undefined {
  return trips.filter((t) => t.to >= today).sort((a, b) => a.from.localeCompare(b.from))[0];
}

export type PackRow = { itemId: string; need: number; have: number; missing: number };
/** What each stock item with a known pace needs for the trip, with the margin, and what is missing. */
export function packing(items: Item[], entries: Entry[], moves: StockMove[], days: number, margin: number, now: number): PackRow[] {
  const rows: PackRow[] = [];
  for (const item of items) {
    const seen = resolveItem(item, entries, moves, now);
    const usage = effectiveUsage(seen);
    if (!usage) continue;
    const need = Math.max(1, Math.ceil(usage * days * margin - 1e-9));
    // An opened pen or box still counts as one.
    const have = Math.ceil(seen.qty);
    rows.push({ itemId: item.id, need, have, missing: Math.max(0, need - have) });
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

/** The day of a sick day: 1 on the day it began, counted in calendar days. */
export const dayNumber = (since: string, today: string) => Math.max(1, tripDays({ from: since, to: today }));

/** The next check time by the clock, today or tomorrow. */
export function nextCheck(every: number, now: number): { time: string; tomorrow: boolean } {
  const plans = sickPlan(every, now);
  const today = dayOf(now);
  const p = plans.find((x) => x.day === today) ?? plans[0];
  return { time: p.time, tomorrow: p.day !== today };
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
