// Typed stock items: pure helpers (type inference, posologie, insulin usage from the
// log, open-container expiry, site rotation). No I/O, fully unit-tested.
// Reminders and arithmetic only, never dosing advice.

import type { Entry, InsulinType } from './diabetes';
import { calendarDays, countedAt, DAY_MS, effectiveUsage, estimateQty, isCycle, type Item, type StockMove } from './predict';
import type { Reminder } from './reminders';

export type ItemType = 'sensor' | 'pumpSite' | 'insulin' | 'medication' | 'supply' | 'other';
export const ITEM_TYPES: ItemType[] = ['sensor', 'pumpSite', 'insulin', 'medication', 'supply', 'other'];
export type InsulinFormat = 'pen' | 'cartridge' | 'vial';

/** Plain JSON, every field optional. Which ones matter depends on the item's type. */
export type Details = {
  // sensor + pumpSite
  model?: string; // sensor model or pump set name
  warmupHours?: number;
  site?: string; // reserved: the last site is the end of `sites`
  /** Sites used at each change, oldest first (capped), to suggest the next one. */
  sites?: string[];
  // insulin
  brand?: string;
  kind?: InsulinType;
  format?: InsulinFormat;
  unitsPerContainer?: number;
  openedAt?: number; // epoch ms
  openDays?: number; // days of use once opened
  // medication
  dose?: number;
  doseUnit?: string;
  /** How much of the dose unit one stock unit holds (1000 for a 1000 mg pill): lets a dose in mg count pills. */
  strength?: number;
  times?: string[]; // 'HH:mm'
  everyDays?: number;
  /** Every N days: a day a dose is due (YYYY-MM-DD), past or to come; none: counted from when the item was added. */
  startDay?: string;
  endDate?: string; // YYYY-MM-DD, end of treatment
  prescriber?: string;
  rxEnd?: string; // YYYY-MM-DD, end of the prescription, as typed on the item
  /** End of the prescription record that covers the item (lib/rxLink.ts): goes first, and goes away with the record. */
  recordEnd?: string;
  rxLeadDays?: number;
  notes?: string;
};

export const DEFAULT_OPEN_DAYS = 28;
export const DEFAULT_RX_LEAD_DAYS = 14;
export const INSULIN_WINDOW_DAYS = 14;
const MAX_SITE_HISTORY = 12;

/* ---------- Type inference (migration of old items) ---------- */

const NAME_HINTS: [RegExp, ItemType][] = [
  [/capteur|sensor|cgm|libre|dexcom|simplera|guardian/i, 'sensor'],
  [/cath[eé]ter|pump site|infusion|r[eé]servoir|quick-?set/i, 'pumpSite'],
  [/needle|aiguille|strip|bandelette|lancet/i, 'supply'],
  [/insulin|insuline|stylo|pen\b|cartouche|flacon|fiasp|novorapid|humalog|lyumjev|tresiba|lantus|toujeo|abasaglar/i, 'insulin'],
  [/pill|comprim|g[eé]lule|m[eé]dic|tablet/i, 'medication'],
];
const ICON_HINTS: Record<string, ItemType> = {
  pulse: 'sensor',
  'git-commit': 'pumpSite',
  eyedrop: 'insulin',
  medical: 'medication',
  remove: 'supply',
  barcode: 'supply',
};

export function inferType(item: Pick<Item, 'name' | 'icon'>): ItemType {
  for (const [re, type] of NAME_HINTS) if (re.test(item.name)) return type;
  return ICON_HINTS[item.icon] ?? 'other';
}

/** The item's type, inferred for items saved before types existed. */
export const typeOf = (item: Pick<Item, 'type' | 'name' | 'icon'>): ItemType => item.type ?? inferType(item);

/** Persist migration: give every old item a type. Keeps ids and every other field. */
export function migrateItems<T extends Pick<Item, 'type' | 'name' | 'icon'>>(items: T[] | undefined): T[] {
  return (items ?? []).map((i) => (i.type ? i : { ...i, type: inferType(i) }));
}

/* ---------- Date + time helpers ---------- */

const pad = (n: number) => String(n).padStart(2, '0');
export const dayOf = (ts: number) => {
  const d = new Date(ts);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
export const timeOf = (ts: number) => {
  const d = new Date(ts);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
export const splitDateTime = (ts: number) => ({ day: dayOf(ts), time: timeOf(ts) });

/**
 * A time as people type it → 'HH:mm', or null: 20:30, 8h30, 8h, 8pm, 8:30 p.m.
 * Never clamps or guesses: an impossible time is null.
 */
export function normTime(text: string): string | null {
  const m = /^\s*(\d{1,2})\s*(?:([:h.])\s*(\d{2})?)?\s*(?:([ap])\.?\s*(?:m\.?)?)?\s*$/i.exec(text);
  if (!m) return null;
  const [, hour, separator, minutes, half] = m;
  // Without am/pm: 24 h, with its separator, and minutes after a colon.
  if (!half && (!separator || (separator.toLowerCase() !== 'h' && !minutes))) return null;
  let h = Number(hour);
  const min = Number(minutes ?? 0);
  if (half) {
    if (h < 1 || h > 12) return null;
    h = (h % 12) + (half.toLowerCase() === 'p' ? 12 : 0);
  }
  return h > 23 || min > 59 ? null : `${pad(h)}:${pad(min)}`;
}

/** Local start of a 'YYYY-MM-DD' day, or null. */
export function parseDay(day: string | undefined): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day ?? '');
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  // 31 February is not 3 March.
  return d.getMonth() === Number(m[2]) - 1 && d.getDate() === Number(m[3]) ? d.getTime() : null;
}

/** Something was typed as a date and it isn't one. */
export const badDay = (day: string | undefined) => !!day && parseDay(day) === null;

/** 'YYYY-MM-DD' + 'HH:mm' → epoch ms (local), or undefined when either is invalid. */
export function joinDateTime(day: string, time: string): number | undefined {
  const start = parseDay(day);
  const hm = normTime(time);
  if (start === null || !hm) return undefined;
  const [h, m] = hm.split(':').map(Number);
  const d = new Date(start);
  d.setHours(h, m, 0, 0);
  return d.getTime();
}

const endOfDay = (day: string | undefined): number | null => {
  const s = parseDay(day);
  if (s === null) return null;
  const d = new Date(s);
  d.setHours(23, 59, 59, 999);
  return d.getTime();
};

/* ---------- Site rotation ---------- */

export const SENSOR_SITES = ['armL', 'armR', 'bellyL', 'bellyR', 'thighL', 'thighR'];
export const PUMP_SITES = ['bellyL', 'bellyR', 'thighL', 'thighR', 'buttL', 'buttR'];
export const sitesFor = (type: ItemType): string[] => (type === 'sensor' ? SENSOR_SITES : type === 'pumpSite' ? PUMP_SITES : []);

/** The site not used for the longest time, starting after the last one used. */
export function nextSite(history: string[] | undefined, options: string[]): string | undefined {
  if (!options.length) return undefined;
  const h = history ?? [];
  const lastUsed = h[h.length - 1];
  const start = lastUsed ? options.indexOf(lastUsed) + 1 : 0;
  const ordered = [...options.slice(start), ...options.slice(0, start)];
  let best = ordered[0];
  let bestAge = h.lastIndexOf(best);
  for (const s of ordered) {
    const at = h.lastIndexOf(s);
    if (at < bestAge) {
      best = s;
      bestAge = at;
    }
  }
  return best;
}

/** History after a change at `site` (no-op without a site). */
export function pushSite(history: string[] | undefined, site: string | undefined): string[] {
  const h = history ?? [];
  return site ? [...h, site].slice(-MAX_SITE_HISTORY) : h;
}

/* ---------- Insulin ---------- */

/**
 * Units per day from the log: the doses of the last `windowDays`, divided by the days that have
 * one, so a day with nothing noted doesn't count as a day without insulin. Today, still under
 * way, only counts when it is the only day. Null with no dose of that kind.
 */
export function insulinBasis(
  entries: Entry[],
  kind: InsulinType,
  now: number,
  windowDays = INSULIN_WINDOW_DAYS,
): { daily: number; days: number } | null {
  const from = now - windowDays * DAY_MS;
  const byDay = new Map<string, number>();
  for (const e of entries) {
    const at = Date.parse(e.at);
    if (e.kind !== 'insulin' || e.insulin !== kind || !(at >= from && at <= now)) continue;
    byDay.set(dayOf(at), (byDay.get(dayOf(at)) ?? 0) + e.value);
  }
  if (byDay.size > 1) byDay.delete(dayOf(now));
  if (!byDay.size) return null;
  return { daily: [...byDay.values()].reduce((a, b) => a + b, 0) / byDay.size, days: byDay.size };
}

export const insulinDailyUnits = (entries: Entry[], kind: InsulinType, now: number, windowDays?: number): number | null =>
  insulinBasis(entries, kind, now, windowDays)?.daily ?? null;

/** Stock units used per day, from the logged doses ÷ units per container. */
export function insulinUsage(d: Details, entries: Entry[], now: number): number | null {
  if (!d.unitsPerContainer || d.unitsPerContainer <= 0) return null;
  const daily = insulinDailyUnits(entries, d.kind ?? 'rapid', now);
  return daily === null ? null : daily / d.unitsPerContainer;
}

/** When the open container should be thrown away, or null if none is open. */
export function openExpiry(d: Details): number | null {
  if (!d.openedAt) return null;
  return d.openedAt + (d.openDays && d.openDays > 0 ? d.openDays : DEFAULT_OPEN_DAYS) * DAY_MS;
}

/** Insulin left, in units (containers × units per container, the open one counted whole). */
export const unitsLeft = (qty: number, d: Details): number | null =>
  d.unitsPerContainer && d.unitsPerContainer > 0 ? Math.round(Math.max(0, qty) * d.unitsPerContainer) : null;

/* ---------- Boxes ---------- */

/** A usual number of units per box, offered as a suggestion only. */
export function boxSuggestion(item: Pick<Item, 'type' | 'name' | 'icon'> & { details?: Details }): number | undefined {
  switch (typeOf(item)) {
    case 'sensor':
      return 1;
    case 'pumpSite':
      return 10;
    case 'insulin':
      return item.details?.format === 'vial' ? 1 : 5;
    case 'medication':
      return 30;
    case 'supply':
      if (/strip|bandelette/i.test(item.name)) return 50;
      return /needle|aiguille|lancet/i.test(item.name) ? 100 : undefined;
    default:
      return undefined;
  }
}

/* ---------- Medication ---------- */

const UNIT_ALIASES: Record<string, string> = {
  cp: 'comprime',
  comprime: 'comprime',
  pill: 'comprime',
  tablet: 'comprime',
  tab: 'comprime',
  gelule: 'gelule',
  gel: 'gelule',
  capsule: 'gelule',
  caps: 'gelule',
  goutte: 'goutte',
  drop: 'goutte',
};

export function normUnit(u: string | undefined): string {
  const base = (u ?? '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '');
  if (UNIT_ALIASES[base]) return UNIT_ALIASES[base];
  const singular = base.replace(/s$/, '');
  return UNIT_ALIASES[singular] ?? singular;
}

export const sameUnit = (a: string | undefined, b: string | undefined) => !!normUnit(a) && normUnit(a) === normUnit(b);

/**
 * A dose in stock units: 1 comprimé of a box of comprimés → 1; 500 mg of a 1000 mg pill → 0.5.
 * Null when the units differ and the strength of one stock unit isn't known.
 */
export function doseToUnits(d: Pick<Details, 'dose' | 'doseUnit' | 'strength'>, stockUnit: string): number | null {
  if (!d.dose || d.dose <= 0) return null;
  if (sameUnit(d.doseUnit, stockUnit)) return d.dose;
  if (d.strength && d.strength > 0) return Math.round((d.dose / d.strength) * 1000) / 1000;
  return null;
}

export const intakesPerDay = (d: Details) => (d.times?.length ?? 0) * (1 / Math.max(1, Math.round(d.everyDays ?? 1)));

/** A weight doesn't count stock: a dose in mg is taken from a box of tablets. */
export const isWeightUnit = (u: string | undefined) => /^(mg|g|µg|μg|mcg|ng|ui|iu)$/.test(normUnit(u));

/** The stock unit that goes with a dose unit: the same one, except for a weight (`current` if it counts pieces, else `piece`). */
export function stockUnitFor(doseUnit: string, current: string | undefined, piece: string): string {
  if (!isWeightUnit(doseUnit)) return plural(doseUnit);
  return ['comprime', 'gelule'].includes(normUnit(current)) ? current!.trim() : piece;
}

/** "comprimé" → "comprimés"; measures (mg, ml) stay as they are. */
const plural = (u: string) => (/^(mg|ml|g|µg|mcg)$/i.test(u.trim()) || u.trim().endsWith('s') ? u.trim() : `${u.trim()}s`);

/**
 * Stock units used per day from the posologie, when the dose unit is the stock unit
 * (1 comprimé at 08:00 and 20:00 → 2 a day). Undefined otherwise (a dose in mg of a
 * box of comprimés can't be converted here) or once the treatment has ended.
 */
export function posologyUsage(d: Details, stockUnit: string, now: number = Date.now()): number | undefined {
  if (!d.dose || d.dose <= 0 || !d.times?.length) return undefined;
  const units = doseToUnits(d, stockUnit);
  if (units === null) return undefined;
  const end = endOfDay(d.endDate);
  if (end !== null && end < now) return undefined;
  return units * intakesPerDay(d);
}

/**
 * The use per day to save for a medication: the posologie's when it gives one, else the typed one.
 * A figure the posologie gave before, and no longer can (other unit, no strength, no times,
 * treatment over), is dropped rather than kept as if someone had typed it.
 */
export function medicationUsage(
  before: { details?: Details; unit: string; usagePerDay?: number },
  after: { details: Details; unit: string },
  typed: number | undefined,
  retyped: boolean,
  now: number = Date.now(),
): number | undefined {
  const posology = posologyUsage(after.details, after.unit, now);
  if (posology !== undefined) return posology;
  return !retyped && derivedBefore(before) ? undefined : typed;
}

/** Was the stored use per day the posologie's own figure? */
export function derivedBefore(item: { details?: Details; unit: string; usagePerDay?: number }): boolean {
  const was = posologyUsage({ ...item.details, endDate: undefined }, item.unit);
  return was !== undefined && was === item.usagePerDay;
}

/**
 * The next intake times after `now`. Every N days counts from `details.startDay`, else from the
 * day the item was added (`anchor`). A start still to come: nothing before it.
 */
export function nextIntakes(d: Details, now: number, anchor: number, count = 3): number[] {
  const times = [...new Set(d.times ?? [])].sort();
  if (!times.length) return [];
  const every = Math.max(1, Math.round(d.everyDays ?? 1));
  const end = endOfDay(d.endDate);
  const start = parseDay(d.startDay);
  const a = new Date(start ?? anchor);
  const startA = new Date(a.getFullYear(), a.getMonth(), a.getDate()).getTime();
  // From today, or from a later start.
  const from = new Date(start !== null && startA > now ? startA : now);
  const out: number[] = [];
  for (let i = 0; i < 400 && out.length < count; i++) {
    const day = new Date(from.getFullYear(), from.getMonth(), from.getDate() + i);
    if (Math.round((day.getTime() - startA) / DAY_MS) % every !== 0) continue;
    for (const hm of times) {
      const [h, m] = hm.split(':').map(Number);
      const ts = new Date(day.getFullYear(), day.getMonth(), day.getDate(), h, m).getTime();
      if (ts <= now) continue;
      if (end !== null && ts > end) return out;
      if (out.length < count) out.push(ts);
    }
  }
  return out;
}

/**
 * The next intakes of an item as its reminders will ring them, when it has some: a date moved on
 * a reminder shows on the item too. Else from its details.
 */
export function upcomingIntakes(item: Pick<Item, 'id' | 'createdAt' | 'details'>, reminders: Pick<Reminder, 'preset' | 'enabled' | 'time' | 'everyDays' | 'nextDue'>[], now: number, count = 3): number[] {
  const d = item.details ?? {};
  const mine = reminders.filter((r) => r.enabled && r.time && r.preset?.startsWith(`med:${item.id}:`));
  if (!mine.length) return nextIntakes(d, now, item.createdAt, count);
  const all = mine.flatMap((r) => nextIntakes({ times: [r.time!], everyDays: r.everyDays, startDay: r.nextDue, endDate: d.endDate }, now, item.createdAt, count));
  return [...new Set(all)].sort((a, b) => a - b).slice(0, count);
}

/* ---------- Minimum in stock ---------- */

/**
 * The "alert below" a new item starts with, from what is known of it: a medicine keeps about a
 * week of its use (an injection every two weeks: 1, not 7), insulin one vial or two pens.
 */
export function defaultMinQty(type: 'insulin' | 'medication', d: Details, stockUnit: string): number {
  if (type === 'insulin') return d.format === 'vial' ? 1 : 2;
  // A dose that can't be converted takes 1 each time (lib/consume.ts intakeUses).
  const perDay = posologyUsage({ ...d, endDate: undefined }, stockUnit) ?? intakesPerDay(d);
  // Rounded first: 1/7 a day over a week is 1, not 1.0000000000000002 rounded up to 2.
  return Math.max(1, Math.ceil(Math.round(perDay * 7 * 1000) / 1000));
}

/** The prescription's end that counts: the record's, else the typed one. */
export const rxEndOf = (d: Details) => d.recordEnd ?? d.rxEnd;

/** Days until the prescription ends (negative once over), and whether to warn. */
export function rxState(d: Details, now: number): { daysLeft: number; level: 'ok' | 'soon' | 'now' } | null {
  const end = endOfDay(rxEndOf(d));
  if (end === null) return null;
  const daysLeft = Math.ceil((end - now) / DAY_MS);
  const lead = d.rxLeadDays ?? DEFAULT_RX_LEAD_DAYS;
  return { daysLeft, level: end < now ? 'now' : daysLeft <= lead ? 'soon' : 'ok' };
}

/** One routine reminder per intake time not already created for this item. */
export function intakeReminders(
  item: Pick<Item, 'id' | 'name'> & { unit?: string },
  d: Details,
  existing: Pick<Reminder, 'preset'>[],
  now: number,
  anchor: number,
  fmt: (n: number) => string = String,
  /** The dose unit as it goes beside the dose: "2 tablets". */
  word: (n: number, unit: string) => string = (_, unit) => unit,
): Omit<Reminder, 'id'>[] {
  const every = Math.max(1, Math.round(d.everyDays ?? 1));
  const dose = d.dose ? ` · ${fmt(d.dose)}${d.doseUnit ? ` ${word(d.dose, d.doseUnit)}` : ''}` : '';
  return [...new Set(d.times ?? [])]
    .sort()
    .filter((time) => !existing.some((r) => r.preset === `med:${item.id}:${time}`))
    .map((time) => ({
      kind: 'custom' as const,
      title: `${item.name}${dose}`,
      time,
      everyDays: every,
      nextDue: dayOf(nextIntakes({ ...d, times: [time], endDate: undefined }, now - 1, anchor, 1)[0] ?? now),
      enabled: true,
      preset: `med:${item.id}:${time}`,
      // Marking it done takes this much out of the stock.
      itemId: item.id,
      uses: (item.unit ? doseToUnits(d, item.unit) : null) ?? 1,
    }));
}

/* ---------- Putting it together ---------- */

/**
 * The item as the predictor should see it: insulin use from the log, medication use
 * from the posologie, an opened container's expiry, and what is probably left of what is used
 * every day. Stored fields are never touched: what comes back is only to be judged, not saved.
 * Every ranking and warning goes through here.
 */
export function resolveItem(item: Item, entries: Entry[], moves: StockMove[], now: number): Item {
  if (item.estimate) return item;
  const d = item.details ?? {};
  const type = typeOf(item);
  let usagePerDay = item.usagePerDay;
  let expiresAt = item.expiresAt;
  if (type === 'insulin') {
    // The log is the main person's (D-43, 1 A): someone else's insulin isn't counted from it.
    usagePerDay = insulinUsage(d, item.for ? [] : entries, now) ?? usagePerDay;
    const open = openExpiry(d);
    if (open !== null) expiresAt = expiresAt === undefined ? open : Math.min(expiresAt, open);
  } else if (type === 'medication') {
    usagePerDay = posologyUsage(d, item.unit, now) ?? usagePerDay;
  }
  const out = usagePerDay === item.usagePerDay && expiresAt === item.expiresAt ? item : { ...item, usagePerDay, expiresAt };
  // Spares of what is changed every N days go down one "changed" at a time, their dates say the rest.
  const usage = effectiveUsage(out);
  const since = countedAt(item, moves);
  // Without any date to count from (very old data), nothing is guessed.
  if (!usage || isCycle(out) || since === undefined) return out;
  // A finished treatment takes nothing more.
  const until = Math.min(now, (type === 'medication' ? endOfDay(d.endDate) : null) ?? now);
  return { ...out, qty: estimateQty(item, usage, moves, until), estimate: { stored: item.qty, countedAt: since } };
}

/**
 * An edit as it is saved. A daily use that is added or changed applies from now on, not to
 * the days since the last count: what was probably left becomes the count.
 */
export function usageFromNow(item: Item, patch: Partial<Item>, entries: Entry[], moves: StockMove[], now: number): Partial<Item> {
  const daily = (i: Item) => (isCycle(i) ? null : effectiveUsage(i));
  const before = resolveItem(item, entries, moves, now);
  const after = resolveItem({ ...item, ...patch }, entries, moves, now);
  // A finished treatment taken up again takes nothing for the time in between.
  const ended = (i: Item) => typeOf(i) === 'medication' && (endOfDay(i.details?.endDate) ?? Infinity) < now;
  if (daily(before) === daily(after) && !(ended(item) && !ended({ ...item, ...patch }))) return patch;
  if (!before.estimate) return { ...patch, countedAt: now };
  // Past days taken off the quantity: their rings are in it. The estimate counts whole days from
  // the old count's time of day, so today's rings up to that time are in it too.
  const old = new Date(before.estimate.countedAt);
  const spent = calendarDays(old.getTime(), now) > 0;
  const covered = Math.min(now, new Date(now).setHours(old.getHours(), old.getMinutes(), old.getSeconds(), old.getMilliseconds()));
  return { ...patch, countedAt: now, qty: before.qty, ...(spent ? { coveredTo: covered } : {}) };
}

/** `resolveItem` for a whole stock, each item once. */
export function seeing(entries: Entry[], moves: StockMove[], now: number): (item: Item) => Item {
  const seen = new Map<Item, Item>();
  return (item) => {
    let out = seen.get(item);
    if (!out) seen.set(item, (out = resolveItem(item, entries, moves, now)));
    return out;
  };
}

/** Defaults for the add flow. */
export const SENSOR_MODELS: { name: string; days: number; warmup: number }[] = [
  { name: 'Simplera Sync', days: 7, warmup: 2 },
  { name: 'Guardian 4', days: 7, warmup: 2 },
  { name: 'Libre 3', days: 14, warmup: 1 },
  { name: 'Dexcom G7', days: 10, warmup: 0.5 },
];
export const PUMP_SETS: { name: string; days: number }[] = [
  { name: 'Medtronic Extended', days: 7 },
  { name: 'Quick-set', days: 3 },
  { name: 'Silhouette', days: 3 },
];
export const INSULINS: { name: string; kind: InsulinType }[] = [
  { name: 'Fiasp', kind: 'rapid' },
  { name: 'NovoRapid', kind: 'rapid' },
  { name: 'Humalog', kind: 'rapid' },
  { name: 'Lyumjev', kind: 'rapid' },
  { name: 'Tresiba', kind: 'basal' },
  { name: 'Lantus', kind: 'basal' },
  { name: 'Toujeo', kind: 'basal' },
  { name: 'Abasaglar', kind: 'basal' },
];
export const FORMAT_UNITS: Record<InsulinFormat, number> = { pen: 300, cartridge: 300, vial: 1000 };
