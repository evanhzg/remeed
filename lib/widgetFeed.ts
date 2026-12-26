// What the iOS home-screen widget (Scriptable) shows, computed on the server
// from the synced records. Pure and unit-tested; served by supabase/functions/widget.
// Times are shifted to the phone's wall clock like lib/pushPlan.ts does.
import type { CarelinkStatus } from './carelinkParse';
import { named, reminderTag } from './tagName';
import { cgmTrend, type Reading } from './cgm';
import { classify, dayKey, DEFAULT_SETTINGS, type Entry, formatGlucose, type Range, type Settings, trend, SEVERE_LOW } from './diabetes';
import { dayIn, dueSteps, type Goal, type Step } from './goals';
import { resolveItem, typeOf } from './itemTypes';
import { type Item, type StockMove, status } from './predict';
import { usesPump } from './pump';
import { offsetMs } from './pushPlan';
import { CHECK_IN, hasAt, isRoutine, type Reminder, resolveAll, shiftReminder } from './reminders';
import { type Block, cleanPrefs, defaultPrefs, type Look } from './widgetPrefs';

export type Feed = {
  v: 1;
  /** When the feed was made (real time, ISO). */
  at: string;
  lang: 'fr' | 'en';
  glucose: null | { text: string; unit: string; arrow: string; range: Range; minutes: number; sensor: boolean };
  /** `pump`: on an insulin pump, where the dose is called "basale". */
  basal: { done: boolean; due?: string; pump?: boolean };
  next: { title: string; when: string; late: boolean }[];
  stock: { name: string; text: string; now: boolean }[];
  pump: null | { reservoir?: number; battery?: number; sensorHours?: number; iob?: number; stale: boolean };
  // Added after the first widgets went out: optional, so an older cached feed still draws.
  /** Last 3 h of sensor readings, oldest first: [minutes before `at`, mg/dL]. */
  spark?: [number, number][];
  /** Target range in mg/dL: [low, high]. */
  target?: [number, number];
  /** Share of the last 24 h of sensor readings in the target range, in %; left out with too few. */
  tir?: number;
  /** Goal steps due today or late, three at most. */
  steps?: { title: string; late: boolean }[];
  /** What to show, in order (lib/widgetPrefs.ts). Data of a hidden block is left out above. */
  show?: Block[];
  look?: Look;
  /** Today's check-in: done or not, never what it says. */
  check?: { done: boolean };
};

/** A sensor reading older than this is no longer the current glucose. */
const CURRENT_MS = 45 * 60_000;
export const SPARK_MINUTES = 180;
/** Time in range is over a day, and needs three hours of readings (36, one each 5 minutes) to mean anything. */
export const TIR_MINUTES = 24 * 60;
const TIR_MIN_READINGS = 36;

export type FeedInput = {
  now: number;
  tz: string;
  lang: 'fr' | 'en';
  reminders: Reminder[];
  items: Item[];
  moves?: StockMove[];
  entries: Entry[];
  readings: Reading[];
  settings?: Partial<Settings>;
  carelink?: CarelinkStatus | null;
  goals?: Goal[];
  steps?: Step[];
  /** settings/widget, settings/care, and when the last check-in was. */
  prefs?: unknown;
  care?: { conditions?: string[]; measures?: string[] } | null;
  lastCheck?: string;
};

const ARROWS = { upFast: '↑↑', up: '↗', flat: '→', down: '↘', downFast: '↓↓' } as const;

const TEXT = {
  fr: {
    late: 'En retard',
    tomorrow: 'Demain',
    days: (n: number) => `dans ${n} j`,
    runOut: (n: number) => (n < 1 ? 'épuisé' : `~${Math.floor(n)} j`),
    change: 'à changer',
    low: 'stock bas',
    expiry: 'expire',
    appointment: 'Rendez-vous',
    reminder: 'Rappel',
    item: 'Article de stock',
    step: 'Étape',
  },
  en: {
    late: 'Late',
    tomorrow: 'Tomorrow',
    days: (n: number) => `in ${n} d`,
    runOut: (n: number) => (n < 1 ? 'out' : `~${Math.floor(n)} d`),
    change: 'change due',
    low: 'low stock',
    expiry: 'expires',
    appointment: 'Appointment',
    reminder: 'Reminder',
    item: 'Stock item',
    step: 'Step',
  },
};

const pad = (n: number) => String(n).padStart(2, '0');
const clock = (t: number) => {
  const d = new Date(t);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

export function buildFeed(input: FeedInput): Feed {
  const tx = TEXT[input.lang] ?? TEXT.fr;
  const shift = (t: number) => t + offsetMs(input.tz, t);
  const shiftIso = (iso?: string) => (iso ? new Date(shift(Date.parse(iso))).toISOString() : iso);
  const now = shift(input.now);
  const settings: Settings = { ...DEFAULT_SETTINGS, ...input.settings };

  const entries = input.entries.map((e) => ({ ...e, at: shiftIso(e.at)! }));
  const readings = input.readings.map((r) => ({ ...r, at: shiftIso(r.at)! })).sort((a, b) => a.at.localeCompare(b.at));
  const items = input.items.map((i) => ({
    ...i,
    lastChangedAt: i.lastChangedAt === undefined ? undefined : shift(i.lastChangedAt),
    expiresAt: i.expiresAt === undefined ? undefined : shift(i.expiresAt),
    createdAt: i.createdAt === undefined ? i.createdAt : shift(i.createdAt),
    countedAt: i.countedAt === undefined ? undefined : shift(i.countedAt),
  }));
  const moves = (input.moves ?? []).map((m) => ({ ...m, at: shift(m.at) }));
  const reminders = input.reminders.map((r) => shiftReminder(r, shiftIso));

  // Glucose: the newest of the sensor and the log.
  const manual = entries.filter((e) => e.kind === 'glucose').sort((a, b) => Date.parse(b.at) - Date.parse(a.at))[0];
  const newest = readings[readings.length - 1];
  const sensor = newest && now - Date.parse(newest.at) <= CURRENT_MS ? newest : undefined;
  let glucose: Feed['glucose'] = null;
  const fromSensor = !!sensor && (!manual || Date.parse(sensor.at) >= Date.parse(manual.at));
  const last = fromSensor ? sensor : manual;
  if (last && now - Date.parse(last.at) <= 12 * 3_600_000) {
    const t = fromSensor ? cgmTrend(readings) : trend(entries, manual!);
    glucose = {
      text: formatGlucose(last.value, settings.unit),
      unit: settings.unit,
      arrow: t ? ARROWS[t] : '',
      range: classify(last.value, settings),
      minutes: Math.max(0, Math.round((now - Date.parse(last.at)) / 60_000)),
      sensor: fromSensor,
    };
  }

  // Basal: logged today, and when it is due if not.
  const today = dayKey(new Date(now).toISOString());
  const done = entries.some((e) => e.kind === 'insulin' && e.insulin === 'basal' && dayKey(e.at) === today);
  const pumpUser = usesPump(input);
  const resolved = resolveAll(reminders, { now, items, entries, pump: pumpUser });
  const basalReminder = resolved.find((r) => r.kind === 'basal' && isRoutine(r));
  const basal: Feed['basal'] = { done, ...(pumpUser ? { pump: true } : {}) };
  if (!done && basalReminder?.dueAt) basal.due = clock(basalReminder.dueAt);

  // Next things to do: late, today, tomorrow; three at most.
  const next = resolved
    .filter((r) => r.dueAt !== null && (r.state === 'overdue' || r.state === 'today' || r.state === 'soon'))
    .filter((r) => !(r.kind === 'basal' && isRoutine(r)) && r.preset !== CHECK_IN)
    .slice(0, 3)
    .map((r) => {
      const late = r.state === 'overdue';
      const timed = isRoutine(r) || hasAt(r) || r.kind === 'change';
      let when = late ? tx.late : r.state === 'soon' ? (r.days === 1 ? tx.tomorrow : tx.days(r.days ?? 0)) : '';
      if (!late && timed && r.dueAt) when = `${when ? `${when} ` : ''}${clock(r.dueAt)}`;
      const who = r.practitioner ? ` · ${r.practitioner}` : '';
      return { title: named(`${r.title}${who}`, reminderTag(r, items)), plain: r.kind === 'appointment' ? tx.appointment : tx.reminder, when: when || clock(r.dueAt!), late };
    });

  // Stock: what needs buying or changing soon, most urgent first.
  const stock = items
    .map((i) => ({ i, s: status(resolveItem(i, entries, moves, now), now) }))
    .filter(({ s }) => s.level !== 'ok')
    .sort((a, b) => (a.s.level === b.s.level ? (a.s.dueAt ?? Infinity) - (b.s.dueAt ?? Infinity) : a.s.level === 'now' ? -1 : 1))
    .slice(0, 3)
    .map(({ i, s }) => ({
      // Whom it is for after its name, as in the pushes (discreet mode still hides both).
      name: named(i.name, i.for),
      now: s.level === 'now',
      text:
        s.reason === 'change' && typeOf(i) !== 'medication'
          ? tx.change
          : s.reason === 'expiry'
            ? tx.expiry
            : s.daysLeft !== null
              ? tx.runOut(s.daysLeft)
              : tx.low,
    }));

  const cl = input.carelink;
  const pump: Feed['pump'] =
    cl && cl.status === 'connected' && !cl.provider
      ? {
          reservoir: cl.reservoirUnits === undefined ? undefined : Math.round(cl.reservoirUnits),
          battery: cl.pumpBatteryPercent,
          sensorHours: cl.sensorHoursLeft === undefined ? undefined : Math.round(cl.sensorHoursLeft),
          iob: cl.activeInsulin === undefined ? undefined : Math.round(cl.activeInsulin * 10) / 10,
          stale: !cl.lastReading || input.now - Date.parse(cl.lastReading) > 20 * 60_000,
        }
      : null;

  // One point per 5-minute slot (the newest wins), so 36 at most.
  const slots = new Map<number, [number, number]>();
  for (const r of readings) {
    const minutes = Math.max(0, Math.round((now - Date.parse(r.at)) / 60_000));
    if (minutes < SPARK_MINUTES) slots.set(Math.floor(minutes / 5), [minutes, r.value]);
  }
  const spark = [...slots.values()].sort((a, b) => b[0] - a[0]);
  const day = readings.filter((r) => now - Date.parse(r.at) < TIR_MINUTES * 60_000);
  const tir = day.length >= TIR_MIN_READINGS ? Math.round((100 * day.filter((r) => classify(r.value, settings) === 'in').length) / day.length) : undefined;

  // Due days are the person's calendar days.
  const todayThere = dayIn(input.tz, input.now);
  const steps = dueSteps(input.goals ?? [], input.steps ?? [], todayThere)
    .slice(0, 3)
    .map((s) => ({ title: s.title, late: s.due! < todayThere }));

  const diabetes = input.care?.conditions ? input.care.conditions.includes('diabetes') : true;
  const checks = !!input.care?.measures?.length;
  const { show, look, discreet } = cleanPrefs(input.prefs) ?? defaultPrefs(diabetes, checks);
  const on = (b: Block) => show.includes(b);
  return {
    v: 1,
    at: new Date(input.now).toISOString(),
    lang: input.lang,
    glucose: on('glucose') ? glucose : null,
    basal: on('basal') ? basal : { done: false },
    next: on('next') ? next.map(({ plain, ...n }) => (discreet ? { ...n, title: plain } : n)) : [],
    stock: on('stock') ? stock.map((s) => (discreet ? { ...s, name: tx.item } : s)) : [],
    pump: on('pump') ? pump : null,
    spark: on('glucose') ? spark : [],
    target: [Math.max(settings.low, SEVERE_LOW), settings.high],
    ...(on('glucose') && tir !== undefined ? { tir } : {}),
    steps: on('steps') ? steps.map((s) => (discreet ? { ...s, title: tx.step } : s)) : [],
    show,
    look,
    ...(on('check') ? { check: { done: !!input.lastCheck && dayIn(input.tz, Date.parse(input.lastCheck)) === todayThere } } : {}),
  };
}
