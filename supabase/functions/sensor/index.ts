// remeed ↔ Dexcom Share and LibreLinkUp (FreeStyle Libre), unofficial and read-only.
// - With a signed-in user's token: {action:'connect', provider, username, password,
//   region?, person?} signs in and starts reading; {action:'disconnect'} forgets all.
// - Every 5 minutes (pg_cron, x-cron-secret): writes new readings as 'cgm' records
//   and a 'settings/carelink' status record (with `provider`), like the carelink function.
// What opens the account stays in sensor_links, encrypted with SENSOR_KEY. Passwords,
// tokens and the makers' answers are never logged or sent back.
import { createClient } from 'npm:@supabase/supabase-js@2';
import {
  DEXCOM, dexcomError, dexcomId, type DexcomRegion, isDexcomRegion, libreHost, libreTicket, parseDexcom, parseLibreGraph,
  parseLibreLogin, parseLibrePeople, type Provider, PROVIDERS, type SensorError, sensorStatus,
} from './_shared/sensorParse.ts';
import { mayStore, mayStoreAmong } from './_shared/mayStore.ts';
import type { CarelinkStatus, Reading } from './_shared/carelinkParse.ts';

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info' };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

/** LibreLinkUp refuses versions older than a minimum it raises now and then. */
const LLU_VERSION = Deno.env.get('LLU_VERSION') ?? '4.16.0';
const TIMEOUT_MS = 12_000;

/** A failure with a name the app knows; its message holds nothing from the account. */
class Failed extends Error {
  constructor(public code: SensorError, detail = '') {
    super(detail ? `${code}: ${detail}` : code);
  }
}

type DexcomSecret = { account: string; password: string; session?: string };
type LibreSecret = { token: string; expires: number; userId: string; person: string };
type Link = { user_id: string; link_id: string; provider: Provider; region: string; secret: string; last_reading_at: string | null };

/* ---------- Encryption ---------- */

const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u));
const unb64 = (s: string) => Uint8Array.from(atob(s), (ch) => ch.charCodeAt(0));
const key = () => {
  const raw = unb64(Deno.env.get('SENSOR_KEY') ?? '');
  if (raw.length !== 32) throw new Failed('server', 'SENSOR_KEY missing');
  return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
};
// Tied to the account it belongs to: a row copied to another account doesn't open.
const tag = (userId: string) => new TextEncoder().encode(`sensor:${userId}`);

async function seal(userId: string, value: unknown): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: tag(userId) }, await key(), new TextEncoder().encode(JSON.stringify(value)));
  return `${b64(iv)}.${b64(new Uint8Array(data))}`;
}

async function open<T>(userId: string, sealed: string): Promise<T> {
  const [iv, data] = sealed.split('.').map(unb64);
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv, additionalData: tag(userId) }, await key(), data);
  return JSON.parse(new TextDecoder().decode(plain));
}

/* ---------- The makers ---------- */

async function request(url: string, init: RequestInit): Promise<{ status: number; body: unknown }> {
  let res: Response;
  try {
    // A redirect would carry the password or token somewhere else.
    res = await fetch(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch {
    throw new Failed('server', 'unreachable');
  }
  const text = await res.text();
  try {
    return { status: res.status, body: JSON.parse(text) };
  } catch {
    return { status: res.status, body: null };
  }
}

const dexcom = (region: DexcomRegion, path: string, body: unknown) =>
  request(`${DEXCOM[region].base}/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(body) });

async function dexcomCall(region: DexcomRegion, path: string, body: unknown): Promise<unknown> {
  const res = await dexcom(region, path, body);
  if (res.status === 429) throw new Failed('locked');
  if (res.status >= 400) {
    const why = dexcomError(res.body);
    throw new Failed(why === 'session' ? 'server' : why, String(res.status));
  }
  return res.body;
}

async function dexcomSession(region: DexcomRegion, account: string, password: string): Promise<string> {
  const session = dexcomId(await dexcomCall(region, 'General/LoginPublisherAccountById', { accountId: account, password, applicationId: DEXCOM[region].app }));
  if (!session) throw new Failed('credentials');
  return session;
}

async function dexcomLogin(region: DexcomRegion, username: string, password: string): Promise<DexcomSecret> {
  const account = dexcomId(await dexcomCall(region, 'General/AuthenticatePublisherAccount', { accountName: username, password, applicationId: DEXCOM[region].app }));
  if (!account) throw new Failed('credentials');
  return { account, password, session: await dexcomSession(region, account, password) };
}

async function dexcomRead(region: DexcomRegion, s: DexcomSecret, since: number, now: number): Promise<{ readings: Reading[]; secret?: DexcomSecret }> {
  const minutes = Math.min(1440, Math.max(30, Math.ceil((now - since) / 60_000) + 10));
  const read = (session: string) => dexcom(region, `Publisher/ReadPublisherLatestGlucoseValues?sessionId=${session}&minutes=${minutes}&maxCount=288`, {});
  let secret: DexcomSecret | undefined;
  // One session serves for hours: signing in at every read would look like an attack.
  let res = s.session ? await read(s.session) : null;
  if (!res || (res.status >= 400 && dexcomError(res.body) === 'session')) {
    secret = { ...s, session: await dexcomSession(region, s.account, s.password) };
    res = await read(secret.session!);
  }
  if (res.status === 429) throw new Failed('locked');
  if (res.status >= 400 || !Array.isArray(res.body)) throw new Failed('server', `read ${res.status}`);
  return { readings: parseDexcom(res.body, now), secret };
}

const lluHeaders = { 'Content-Type': 'application/json', Accept: 'application/json', product: 'llu.ios', version: LLU_VERSION };
const sha256hex = async (s: string) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map((b) => b.toString(16).padStart(2, '0')).join('');

async function libreLogin(username: string, password: string): Promise<{ region: string; token: string; expires: number; userId: string }> {
  let region = '';
  // The first server says which region the account is in.
  for (let hop = 0; hop < 3; hop++) {
    const host = libreHost(region);
    if (!host) throw new Failed('server', 'region');
    const res = await request(`${host}/llu/auth/login`, { method: 'POST', headers: lluHeaders, body: JSON.stringify({ email: username, password }) });
    const login = parseLibreLogin(res.status, res.body);
    if ('error' in login) throw new Failed(login.error, String(res.status));
    if ('ticket' in login) return { region, ...login.ticket, userId: login.userId };
    region = login.redirect.toLowerCase();
  }
  throw new Failed('server', 'redirects');
}

async function libreGet(region: string, s: Pick<LibreSecret, 'token' | 'userId'>, path: string): Promise<unknown> {
  const host = libreHost(region);
  if (!host) throw new Failed('server', 'region');
  const res = await request(host + path, { headers: { ...lluHeaders, Authorization: `Bearer ${s.token}`, 'account-id': await sha256hex(s.userId) } });
  if (res.status === 401) throw new Failed('credentials');
  if (res.status === 429 || res.status === 430) throw new Failed('locked');
  if (res.status >= 400 || !res.body) {
    const why = parseLibreLogin(res.status, res.body);
    throw new Failed('error' in why && why.error === 'outdated' ? 'outdated' : 'server', `read ${res.status}`);
  }
  return res.body;
}

async function libreRead(region: string, s: LibreSecret, now: number): Promise<{ readings: Reading[]; secret?: LibreSecret }> {
  const body = await libreGet(region, s, `/llu/connections/${encodeURIComponent(s.person)}/graph`);
  const next = libreTicket(body);
  return { readings: parseLibreGraph(body, now), secret: next && next.token !== s.token ? { ...s, ...next } : undefined };
}

/* ---------- Records ---------- */

async function writeStatus(userId: string, s: CarelinkStatus) {
  const { error } = await db.from('records').upsert(
    { user_id: userId, store: 'settings', id: 'carelink', data: s, deleted: false, updated_at: new Date().toISOString() },
    { onConflict: 'user_id,store,id' },
  );
  if (error) throw error;
}

/** One read for one account: the readings newer than the last one become 'cgm' records. */
async function poll(link: Link): Promise<number> {
  const now = Date.now();
  const since = link.last_reading_at ? Date.parse(link.last_reading_at) : 0;
  const { readings, secret } =
    link.provider === 'dexcom'
      ? await dexcomRead(link.region as DexcomRegion, await open<DexcomSecret>(link.user_id, link.secret), since, now)
      : await libreRead(link.region, await open<LibreSecret>(link.user_id, link.secret), now);
  const fresh = readings.filter((r) => Date.parse(r.at) > since);
  const stamp = new Date().toISOString();
  if (fresh.length) {
    const { error } = await db.from('records').upsert(
      fresh.map((r) => ({ user_id: link.user_id, store: 'cgm', id: r.id, data: r, deleted: false, updated_at: stamp })),
      { onConflict: 'user_id,store,id' },
    );
    if (error) throw error;
  }
  const last = readings[readings.length - 1];
  // Still the same account: a disconnection made during the read wins.
  const { data, error } = await db
    .from('sensor_links')
    .update({
      status: 'connected',
      last_error: null,
      wait_until: null,
      last_fetch_at: stamp,
      last_reading_at: last && Date.parse(last.at) > since ? last.at : link.last_reading_at,
      updated_at: stamp,
      ...(secret ? { secret: await seal(link.user_id, secret) } : {}),
    })
    .eq('user_id', link.user_id)
    .eq('link_id', link.link_id)
    .select('user_id');
  if (error) throw error;
  if (data.length) await writeStatus(link.user_id, sensorStatus(link.provider, last, link.last_reading_at ?? undefined, now));
  return fresh.length;
}

async function fail(link: Link, e: unknown) {
  const code: SensorError = e instanceof Failed ? e.code : 'server';
  console.error('sensor', link.provider, link.user_id, e instanceof Failed ? e.message : `unexpected ${(e as { code?: string }).code ?? (e as Error).name}`);
  // A refused password isn't tried again: that would lock the person's account. They sign in again.
  const stop = code === 'credentials' || code === 'terms';
  const { data } = await db
    .from('sensor_links')
    .update({
      status: stop ? 'error' : 'connected',
      last_error: code,
      updated_at: new Date().toISOString(),
      ...(stop ? { secret: null } : {}),
      ...(code === 'locked' ? { wait_until: new Date(Date.now() + 60 * 60_000).toISOString() } : {}),
    })
    .eq('user_id', link.user_id)
    .eq('link_id', link.link_id)
    .select('user_id');
  if (stop && data?.length) await writeStatus(link.user_id, { status: 'error', provider: link.provider, error: code, lastFetch: new Date().toISOString() });
}

async function pollAll() {
  const { data, error } = await db.from('sensor_links').select('user_id,link_id,provider,region,secret,last_reading_at').eq('status', 'connected').not('secret', 'is', null).or(`wait_until.is.null,wait_until.lt.${new Date().toISOString()}`);
  if (error) throw error;
  // Without consent to online storage: not read at all, and nothing marked as failed.
  const may = await mayStoreAmong(db, (data as Link[]).map((l) => l.user_id));
  const links = (data as Link[]).filter((l) => may.has(l.user_id));
  let added = 0;
  // A few at a time: one slow account must not hold up the others.
  for (let i = 0; i < links.length; i += 5) {
    const done = await Promise.all(links.slice(i, i + 5).map((l) => poll(l).catch((e) => fail(l, e).then(() => 0, () => 0))));
    added += done.reduce((a, b) => a + b, 0);
  }
  return added;
}

/* ---------- From the app ---------- */

async function connect(userId: string, body: Record<string, unknown>) {
  const provider = PROVIDERS.find((p) => p === body.provider);
  const username = typeof body.username === 'string' ? body.username.trim() : '';
  const password = typeof body.password === 'string' ? body.password : '';
  if (!provider || !username || !password || username.length > 200 || password.length > 200) return { error: 'credentials' };
  // Before the maker hears of it.
  if (!(await mayStore(db, userId))) return { error: 'consent' };
  // One source of readings at a time, or they would overwrite each other.
  const pump = await db.from('carelink_links').select('status').eq('user_id', userId).eq('status', 'connected').maybeSingle();
  if (pump.error) throw pump.error;
  if (pump.data) return { error: 'busy' };
  const allowed = await db.rpc('sensor_try', { p_user: userId });
  if (allowed.error) throw allowed.error;
  if (allowed.data !== true) return { error: 'locked' };

  let region: string;
  let secret: DexcomSecret | LibreSecret;
  if (provider === 'dexcom') {
    region = isDexcomRegion(body.region) ? body.region : 'ous';
    secret = await dexcomLogin(region as DexcomRegion, username, password);
  } else {
    const login = await libreLogin(username, password);
    region = login.region;
    const people = parseLibrePeople(await libreGet(region, login, '/llu/connections'));
    if (!people.length) return { error: 'no-person' };
    const person = people.length === 1 ? people[0] : people.find((p) => p.id === body.person);
    // A parent may follow several people: the app asks which one.
    if (!person) return { people };
    secret = { token: login.token, expires: login.expires, userId: login.userId, person: person.id };
  }
  const link: Link = { user_id: userId, link_id: crypto.randomUUID(), provider, region, secret: await seal(userId, secret), last_reading_at: null };
  const { error } = await db.from('sensor_links').upsert({ ...link, status: 'connected', last_error: null, wait_until: null, updated_at: new Date().toISOString() });
  if (error) throw error;
  await db.from('sensor_tries').delete().eq('user_id', userId);
  try {
    return { ok: true, readings: await poll(link) };
  } catch (e) {
    await fail(link, e);
    return { ok: true, readings: 0, warning: e instanceof Failed ? e.code : 'server' };
  }
}

async function disconnect(userId: string) {
  const { data, error } = await db.from('sensor_links').delete().eq('user_id', userId).select('user_id');
  if (error) throw error;
  if (data.length) await db.from('records').update({ deleted: true, data: null, updated_at: new Date().toISOString() }).eq('user_id', userId).eq('store', 'settings').eq('id', 'carelink');
  return { ok: true };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  try {
    const secret = Deno.env.get('PUSH_CRON_SECRET');
    if (secret && req.headers.get('x-cron-secret') === secret) return json({ added: await pollAll() });

    const token = req.headers.get('Authorization')?.replace(/^Bearer /, '');
    const { data } = token ? await db.auth.getUser(token) : { data: { user: null } };
    if (!data.user) return json({ error: 'unauthorized' }, 401);
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    if (body.action === 'connect') return json(await connect(data.user.id, body));
    if (body.action === 'disconnect') return json(await disconnect(data.user.id));
    return json({ error: 'unknown action' }, 400);
  } catch (e) {
    if (e instanceof Failed) {
      console.error('sensor', e.message);
      return json({ error: e.code });
    }
    console.error('sensor', (e as Error).message);
    return json({ error: 'server' }, 500);
  }
});
