// Dexcom Share and LibreLinkUp (FreeStyle Libre) answers, turned into remeed's
// sensor readings. Pure and unit-tested; used by supabase/functions/sensor.
// Neither is an official API: the shapes follow the community bridges
// (pydexcom, nightscout-librelink-up), so nothing in an answer is trusted.
import type { CarelinkStatus, Reading } from './carelinkParse';

export type Provider = 'dexcom' | 'libre';
export const PROVIDERS: Provider[] = ['dexcom', 'libre'];

/** Why connecting or reading failed, as the app explains it. */
export type SensorError =
  | 'credentials' // wrong name or password
  | 'locked' // too many tries, at the maker or here
  | 'terms' // new terms to accept in the maker's app first
  | 'no-person' // LibreLinkUp account that follows nobody
  | 'outdated' // the maker wants a newer app version: for us to fix
  | 'busy' // another sensor account (CareLink) is connected
  | 'server';

type Json = Record<string, unknown>;
const obj = (v: unknown): Json => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Json) : {});
const str = (v: unknown): string | undefined => (typeof v === 'string' && v ? v : undefined);

const SLOT_MS = 300_000;
const AHEAD_MS = 10 * 60_000;

/** One reading per 5-minute slot, like CareLink's, so every chart and average works the same. */
function collect(list: { at: number | null; value: unknown }[], now: number): Reading[] {
  const out = new Map<number, Reading>();
  for (const { at, value } of list) {
    if (at === null || !Number.isFinite(at) || at > now + AHEAD_MS) continue;
    if (typeof value !== 'number' || !(value >= 20 && value <= 600)) continue;
    const slot = Math.round(at / SLOT_MS);
    out.set(slot, { id: `cl-${slot}`, at: new Date(at).toISOString(), value: Math.round(value) });
  }
  return [...out.values()].sort((a, b) => a.at.localeCompare(b.at));
}

/* ---------- Dexcom ---------- */

export type DexcomRegion = 'ous' | 'us' | 'jp';
export const DEXCOM: Record<DexcomRegion, { base: string; app: string }> = {
  ous: { base: 'https://shareous1.dexcom.com/ShareWebServices/Services', app: 'd89443d2-327c-4a6f-89e5-496bbb0317db' },
  us: { base: 'https://share2.dexcom.com/ShareWebServices/Services', app: 'd89443d2-327c-4a6f-89e5-496bbb0317db' },
  jp: { base: 'https://share.dexcom.jp/ShareWebServices/Services', app: 'd8665ade-9673-4e27-9ff6-92db4ce13d13' },
};
export const isDexcomRegion = (v: unknown): v is DexcomRegion => v === 'ous' || v === 'us' || v === 'jp';

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
/** An account or session id; Dexcom answers all zeros when the login failed. */
export const dexcomId = (body: unknown): string | null => (typeof body === 'string' && UUID.test(body) && !/^[0-]+$/.test(body) ? body : null);

/** [{"WT":"Date(…)","DT":"Date(1691455258000-0400)","Value":85,"Trend":"Flat"}], newest first. `WT` is the instant, in UTC. */
export function parseDexcom(body: unknown, now: number): Reading[] {
  if (!Array.isArray(body)) return [];
  return collect(
    body.map((raw) => {
      const r = obj(raw);
      const ms = /Date\((\d{10,})/.exec(str(r.WT) ?? str(r.ST) ?? str(r.DT) ?? '')?.[1];
      return { at: ms ? Number(ms) : null, value: r.Value };
    }),
    now,
  );
}

/** A refusal's code: 'session' means the session id ran out, a new login is enough. */
export function dexcomError(body: unknown): SensorError | 'session' {
  const b = obj(body);
  const code = str(b.Code) ?? '';
  const message = str(b.Message) ?? '';
  if (code === 'SessionIdNotFound' || code === 'SessionNotValid') return 'session';
  if (code === 'SSO_AuthenticateMaxAttemptsExceeded') return 'locked';
  if (code === 'AccountPasswordInvalid' || (code === 'SSO_InternalError' && /Cannot Authenticate/i.test(message)) || (code === 'InvalidArgument' && /accountName|password|UUID/i.test(message))) return 'credentials';
  return 'server';
}

/* ---------- FreeStyle Libre, through LibreLinkUp ---------- */

/** Abbott's regional server for an account; null for anything that isn't a plain region code. */
export function libreHost(region: unknown): string | null {
  if (region === undefined || region === null || region === '') return 'https://api.libreview.io';
  const r = typeof region === 'string' ? region.toLowerCase() : '';
  if (r === 'ru') return 'https://api.libreview.ru';
  return /^[a-z]{2}\d?$/.test(r) ? `https://api-${r}.libreview.io` : null;
}

export type LibreTicket = { token: string; expires: number };
export type LibreLogin = { redirect: string } | { ticket: LibreTicket; userId: string } | { error: SensorError };

function ticketOf(v: unknown): LibreTicket | null {
  const t = obj(v);
  const token = str(t.token);
  return token ? { token, expires: typeof t.expires === 'number' ? t.expires * 1000 : 0 } : null;
}

export function parseLibreLogin(httpStatus: number, body: unknown): LibreLogin {
  const b = obj(body);
  const data = obj(b.data);
  if (httpStatus === 429 || httpStatus === 430) return { error: 'locked' };
  if (str(data.minimumVersion) || b.status === 920) return { error: 'outdated' };
  if (b.status === 2 || httpStatus === 401) return { error: 'credentials' };
  // "step": new terms or privacy notice, or an address to confirm.
  if (b.status === 4 || data.step) return { error: 'terms' };
  if (data.redirect === true && str(data.region)) return { redirect: str(data.region)! };
  const ticket = ticketOf(data.authTicket);
  const userId = str(obj(data.user).id);
  return httpStatus < 400 && ticket && userId ? { ticket, userId } : { error: 'server' };
}

/** A read's answer may carry a newer ticket. */
export const libreTicket = (body: unknown): LibreTicket | null => ticketOf(obj(body).ticket);

export type Followed = { id: string; name: string };

/** The people a LibreLinkUp account follows. */
export function parseLibrePeople(body: unknown): Followed[] {
  const list = obj(body).data;
  if (!Array.isArray(list)) return [];
  return list.flatMap((raw) => {
    const p = obj(raw);
    const id = str(p.patientId);
    return id ? [{ id, name: [str(p.firstName), str(p.lastName)].filter(Boolean).join(' ') || '?' }] : [];
  });
}

/** "12/17/2026 1:05:09 PM", in UTC. */
function factoryTime(v: unknown): number | null {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4}) (\d{1,2}):(\d{2}):(\d{2}) ([AP])M$/i.exec(str(v) ?? '');
  if (!m) return null;
  const hour = (Number(m[4]) % 12) + (m[7].toUpperCase() === 'P' ? 12 : 0);
  return Date.UTC(Number(m[3]), Number(m[1]) - 1, Number(m[2]), hour, Number(m[5]), Number(m[6]));
}

/** /llu/connections/{id}/graph: the last 12 hours, one point every 15 minutes, plus the current reading. */
export function parseLibreGraph(body: unknown, now: number): Reading[] {
  const data = obj(obj(body).data);
  const graph = Array.isArray(data.graphData) ? data.graphData : [];
  // The current reading last: it wins its slot.
  return collect(
    [...graph, obj(data.connection).glucoseMeasurement].map((raw) => {
      const r = obj(raw);
      return { at: factoryTime(r.FactoryTimestamp), value: r.ValueInMgPerDl };
    }),
    now,
  );
}

/* ---------- Both ---------- */

/** The status record the app shows (the same one as CareLink's, without the pump). */
export function sensorStatus(provider: Provider, last: Reading | undefined, lastAt: string | undefined, now: number): CarelinkStatus {
  return { status: 'connected', provider, lastFetch: new Date(now).toISOString(), lastReading: last?.at ?? lastAt, lastValue: last?.value };
}
