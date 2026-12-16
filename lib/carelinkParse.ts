// CareLink (Medtronic, unofficial "carepartner" API) answers, turned into
// remeed records. Pure and unit-tested; used by supabase/functions/carelink.
// Field names follow the community bridges (cl2ns, nightscout-connect).

import { type Entry, isPlausible, MGDL_PER_MMOL, PUMP_MATCH_MS } from './diabetes';

export type Reading = { id: string; at: string; value: number };

export type CarelinkStatus = {
  status: 'connected' | 'error';
  error?: string;
  lastFetch: string;
  lastReading?: string;
  lastValue?: number;
  trend?: string;
  activeInsulin?: number;
  reservoirUnits?: number;
  pumpBatteryPercent?: number;
  sensorHoursLeft?: number;
  pumpModel?: string;
  sensorModel?: string;
  autoMode?: string;
  pumpSuspended?: boolean;
  /** False when MiniMed Mobile has lost the pump: CareLink then has no new readings. */
  pumpInRange?: boolean;
};

type Json = Record<string, unknown>;
const obj = (v: unknown): Json => (v && typeof v === 'object' ? (v as Json) : {});
const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
const str = (v: unknown): string | undefined => (typeof v === 'string' && v ? v : undefined);

/** The useful part: under patientData (carepartner v13), data.patientData, or the body itself. */
export function patientData(body: unknown): Json {
  const b = obj(body);
  for (const pd of [obj(b.patientData), obj(obj(b.data).patientData)]) if (Object.keys(pd).length) return pd;
  return b;
}

/** How far the wall clock in `tz` is ahead of UTC at `at` (ms). */
export function offsetMs(tz: string, at: number): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(new Date(at));
  const n = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  return Date.UTC(n('year'), n('month') - 1, n('day'), n('hour'), n('minute'), n('second')) - Math.floor(at / 1000) * 1000;
}

/**
 * CareLink timestamps are the pump's wall clock, whatever offset they carry.
 * Read them as wall-clock time in `tz`; if that lands in the future, trust the offset instead.
 */
export function parseTime(s: string, tz: string, now: number): number | null {
  const m = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2}(?::\d{2})?)/.exec(s);
  if (!m) return null;
  const wall = Date.parse(`${m[1]}T${m[2].length === 5 ? `${m[2]}:00` : m[2]}Z`);
  if (Number.isNaN(wall)) return null;
  // Two passes settle the offset around DST changes.
  let utc = wall - offsetMs(tz, wall);
  utc = wall - offsetMs(tz, utc);
  if (utc > now + 10 * 60_000) {
    const direct = Date.parse(s);
    if (!Number.isNaN(direct)) return direct;
  }
  return utc;
}

/** Valid sensor readings, oldest first, with ids stable across polls (one per 5-min slot). */
export function parseReadings(body: unknown, tz: string, now: number): Reading[] {
  const sgs = patientData(body).sgs;
  if (!Array.isArray(sgs)) return [];
  const out = new Map<string, Reading>();
  for (const raw of sgs) {
    const r = obj(raw);
    const value = num(r.sg); // 0 = no reading in that 5-minute slot
    const state = str(r.sensorState);
    if (!value || value < 20 || value > 600 || (state && state !== 'NO_ERROR_MESSAGE')) continue;
    const when = str(r.timestamp) ?? str(r.datetime) ?? str(r.dateTime);
    const at = when ? parseTime(when, tz, now) : null;
    if (at === null || at > now + 10 * 60_000) continue;
    const slot = Math.round(at / 300_000);
    out.set(`cl-${slot}`, { id: `cl-${slot}`, at: new Date(at).toISOString(), value });
  }
  return [...out.values()].sort((a, b) => a.at.localeCompare(b.at));
}

/** A number that may arrive as a string ("4.5", "4,5"). */
const loose = (v: unknown): number | undefined => {
  if (typeof v !== 'string') return num(v);
  const s = v.trim().replace(',', '.');
  return s ? num(Number(s)) : undefined;
};

type Event = Pick<Entry, 'kind' | 'value' | 'insulin' | 'auto'>;

/** What one marker says was eaten, delivered or measured; null when there is nothing to log. */
function readMarker(type: string, v: Json): Event | null {
  if (type === 'MEAL') {
    const value = loose(v.amount);
    return value === undefined ? null : { kind: 'carbs', value };
  }
  if (type === 'INSULIN') {
    if (String(v.completed).toLowerCase() === 'false') return null;
    // A dual or square bolus delivers its second part as "extended".
    const value = (loose(v.deliveredFastAmount) ?? 0) + (loose(v.deliveredExtendedAmount) ?? 0);
    const auto = /AUTO/i.test(String(v.activationType ?? ''));
    return { kind: 'insulin', insulin: 'rapid', value, ...(auto ? { auto } : {}) };
  }
  if (type === 'AUTO_BASAL_DELIVERY') {
    const value = loose(v.bolusAmount) ?? loose(v.deliveredAmount) ?? loose(v.amount);
    return value === undefined ? null : { kind: 'insulin', insulin: 'basal', value, auto: true };
  }
  if (type === 'BG_READING') {
    const value = loose(v.unitValue);
    if (value === undefined) return null;
    return { kind: 'glucose', value: /MMOL/i.test(String(v.bgUnits ?? '')) ? Math.round(value * MGDL_PER_MMOL) : value };
  }
  return null;
}

const EVENT_TYPES = ['MEAL', 'INSULIN', 'AUTO_BASAL_DELIVERY', 'BG_READING'];

/**
 * The pump's meals, boluses, auto basal and fingersticks as log entries, oldest first.
 * The id is the marker's type and minute, so the same event keeps it from one poll to the next.
 */
export function parseEvents(body: unknown, tz: string, now: number): Entry[] {
  const markers = patientData(body).markers;
  if (!Array.isArray(markers)) return [];
  const seen = new Map<string, number>();
  const out: Entry[] = [];
  for (const raw of markers) {
    const m = obj(raw);
    const type = str(m.type);
    if (!type || !EVENT_TYPES.includes(type)) continue;
    const when = str(m.timestamp) ?? str(m.displayTime);
    const at = when ? parseTime(when, tz, now) : null;
    if (at === null || at > now + 10 * 60_000) continue;
    // Counted before anything is skipped: a bolus still running must not renumber its neighbour.
    const base = `pump-${type.toLowerCase()}-${Math.floor(at / 60_000)}`;
    const n = seen.get(base) ?? 0;
    seen.set(base, n + 1);
    const event = readMarker(type, obj(obj(m.data).dataValues));
    if (!event) continue;
    const value = Math.round(event.value * 1000) / 1000; // 0.1 + 0.2 noise, not precision
    if (!isPlausible(event.kind, value)) continue;
    out.push({ ...event, value, id: n ? `${base}-${n}` : base, at: new Date(at).toISOString(), source: 'pump' });
  }
  return out.sort((a, b) => a.at.localeCompare(b.at));
}

/** How far apart two values may be and still be the same dose or meal, besides 10 %. */
const SLACK = { insulin: 0.5, carbs: 5, glucose: 0 };

/**
 * Drops the pump events already typed in by hand (manual wins): same kind, within 15 minutes,
 * about the same value. One manual entry accounts for one event, the oldest, so that later
 * events never change what was decided earlier. What the pump did on its own is always kept.
 */
export function withoutManual(events: Entry[], manual: Entry[]): Entry[] {
  const free = manual.filter((m) => !m.source);
  return events.filter((e) => {
    if (e.auto) return true;
    const i = free.findIndex(
      (m) =>
        m.kind === e.kind &&
        (e.kind !== 'insulin' || (m.insulin ?? 'rapid') === e.insulin) &&
        Math.abs(Date.parse(m.at) - Date.parse(e.at)) <= PUMP_MATCH_MS &&
        Math.abs(m.value - e.value) <= Math.max(SLACK[e.kind], m.value * 0.1) + 1e-9,
    );
    if (i < 0) return true;
    free.splice(i, 1);
    return false;
  });
}

export function parseStatus(body: unknown, readings: Reading[], now: number): CarelinkStatus {
  const p = patientData(body);
  const last = readings[readings.length - 1];
  return {
    status: 'connected',
    lastFetch: new Date(now).toISOString(),
    lastReading: last?.at,
    lastValue: last?.value,
    trend: str(p.lastSGTrend),
    activeInsulin: num(obj(p.activeInsulin).amount),
    reservoirUnits: num(p.reservoirRemainingUnits),
    pumpBatteryPercent: num(p.pumpBatteryLevelPercent) ?? num(p.medicalDeviceBatteryLevelPercent),
    sensorHoursLeft: num(p.sensorDurationHours),
    pumpModel: str(obj(p.medicalDeviceInformation).modelNumber) ?? str(p.medicalDeviceFamily),
    sensorModel: str(obj(p.cgmInfo).sensorProductModel),
    autoMode: str(obj(p.therapyAlgorithmState).autoModeShieldState),
    pumpSuspended: typeof p.pumpSuspended === 'boolean' ? p.pumpSuspended : undefined,
    pumpInRange: typeof p.conduitInRange === 'boolean' ? p.conduitInRange && p.pumpCommunicationState !== false : undefined,
  };
}

/** The code and state from the pasted redirect (com.medtronic.carepartner:/sso?code=…&state=…). */
export function parseRedirect(text: string): { code: string; state?: string } | null {
  const code = /[?&]code=([^&\s"']+)/.exec(text)?.[1];
  if (!code) return null;
  const state = /[?&]state=([^&\s"']+)/.exec(text)?.[1];
  return { code: decodeURIComponent(code), state: state && decodeURIComponent(state) };
}

const ZONES: Record<string, string> = {
  'Europe/Paris': 'FR', 'Europe/Brussels': 'BE', 'Europe/Luxembourg': 'LU', 'Europe/Zurich': 'CH', 'Europe/Monaco': 'MC',
  'Europe/Berlin': 'DE', 'Europe/Madrid': 'ES', 'Europe/Rome': 'IT', 'Europe/Amsterdam': 'NL', 'Europe/Lisbon': 'PT',
  'Europe/London': 'GB', 'Europe/Dublin': 'IE', 'Europe/Vienna': 'AT', 'America/Montreal': 'CA', 'America/Toronto': 'CA',
  'Indian/Reunion': 'RE', 'America/Martinique': 'MQ', 'America/Guadeloupe': 'GP', 'America/Cayenne': 'GF', 'Pacific/Noumea': 'NC',
};

/**
 * The country Medtronic's sign-in needs (its one-time-code step breaks without one):
 * from the time zone, else the browser's languages (fr-FR → FR), else FR.
 */
export function countryCode(tz: string | undefined, langs: readonly string[] = []): string {
  if (tz && ZONES[tz]) return ZONES[tz];
  for (const l of langs) {
    const region = /^[a-z]{2,3}[-_]([A-Za-z]{2})\b/.exec(l)?.[1];
    if (region) return region.toUpperCase();
  }
  return 'FR';
}
