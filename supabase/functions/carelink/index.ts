// remeed ↔ Medtronic CareLink (unofficial carepartner API, EU), read-only.
// - With a signed-in user's token: {action:'start'} returns a CareLink login URL
//   (PKCE); {action:'finish', redirect} exchanges the pasted redirect for tokens;
//   {action:'disconnect'} forgets them.
// - Every 5 minutes (pg_cron, x-cron-secret): refreshes tokens, reads the pump
//   and sensor, and writes readings as 'cgm' records, the pump's meals, doses
//   and fingersticks as 'entry' records, plus a 'settings/carelink' status record. Tokens stay in carelink_links (service only),
//   encrypted with SENSOR_KEY. Medtronic's answers hold names and serial numbers: never stored, logged or sent back.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { type CarelinkStatus, hourlyToWrite, isHourly, parseEvents, parseReadings, parseRedirect, parseStatus, withoutManual } from './_shared/carelinkParse.ts';
import { mayStore, mayStoreAmong } from './_shared/mayStore.ts';
import type { Entry } from './_shared/diabetes.ts';
import { isSealed, seal, sealKey, unseal } from './_shared/seal.ts';

const DISCOVERY = 'https://clcloud.minimed.eu/connect/carepartner/v13/discover/android/3.6';
const UA = 'Dalvik/2.1.0 (Linux; U; Android 10; Nexus 5X Build/QQ3A.200805.001)';

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info' };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

type Link = {
  user_id: string;
  status: string;
  state: string | null;
  verifier: string | null;
  token_url: string;
  client_id: string;
  audience: string | null;
  scope: string | null;
  redirect_uri: string;
  cumulus_url: string;
  carelink_url: string;
  access_token: string | null;
  refresh_token: string | null;
  access_expires_at: string | null;
  username: string | null;
  role: string | null;
  tz: string;
  last_reading_at: string | null;
};

const b64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const random = (n: number) => b64url(crypto.getRandomValues(new Uint8Array(n)));
const sha256 = async (s: string) => b64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))));

function jwtClaims(token: string): Record<string, unknown> {
  try {
    return JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
  } catch {
    return {};
  }
}

async function getJson(url: string, init?: RequestInit) {
  const res = await fetch(url, init);
  const text = await res.text();
  if (!res.ok) throw new Error(`${res.status} ${url.split('?')[0]}`);
  return text ? JSON.parse(text) : {};
}

/** Medtronic's discovery → EU endpoints and the Auth0 client. */
async function discover() {
  const d = await getJson(DISCOVERY, { headers: { 'User-Agent': UA } });
  const cp = (d.CP as Record<string, string>[]).find((c) => String(c.region).toLowerCase() === 'eu');
  if (!cp) throw new Error('CareLink EU region not found in discovery');
  const sso = await getJson(cp[cp.UseSSOConfiguration]);
  const base = sso.issuer
    ? String(sso.issuer).replace(/\/$/, '')
    : `https://${sso.server.hostname}${sso.server.port && sso.server.port !== 443 ? `:${sso.server.port}` : ''}${sso.server.prefix ? `/${String(sso.server.prefix).replace(/^\/|\/$/g, '')}` : ''}`;
  return {
    authorizeUrl: base + sso.system_endpoints.authorization_endpoint_path,
    tokenUrl: base + sso.system_endpoints.token_endpoint_path,
    clientId: sso.client.client_id as string,
    scope: sso.client.scope as string,
    audience: (sso.client.audience as string) ?? null,
    redirectUri: sso.client.redirect_uri as string,
    cumulusUrl: cp.baseUrlCumulus,
    carelinkUrl: cp.baseUrlCareLink,
  };
}

/* ---------- Tokens at rest ---------- */

const key = () => sealKey(Deno.env.get('SENSOR_KEY'));
const owner = (userId: string) => `carelink:${userId}`;

/** The link with its tokens readable. Ones stored before encryption are encrypted on the way. */
async function unlock(link: Link): Promise<Link> {
  const k = await key();
  const read = (v: string | null) => (v && isSealed(v) ? unseal(k, owner(link.user_id), v) : v);
  const open = { ...link, access_token: await read(link.access_token), refresh_token: await read(link.refresh_token) };
  const plain = [link.access_token, link.refresh_token].some((v) => v && !isSealed(v));
  if (plain) {
    const { error } = await db.from('carelink_links').update(await locked(link.user_id, open)).eq('user_id', link.user_id);
    if (error) throw error;
  }
  return open;
}

async function locked(userId: string, t: { access_token: string | null; refresh_token: string | null }) {
  const k = await key();
  const write = (v: string | null) => (v ? seal(k, owner(userId), v) : null);
  return { access_token: await write(t.access_token), refresh_token: await write(t.refresh_token) };
}

async function saveTokens(userId: string, t: Record<string, unknown>, keepRefresh: string | null) {
  const access = t.access_token as string;
  const exp = Number(jwtClaims(access).exp) || Math.floor(Date.now() / 1000) + Number(t.expires_in ?? 3600);
  const patch = {
    access_token: access,
    // Refresh tokens are single-use: always keep the newest one.
    refresh_token: (t.refresh_token as string) ?? keepRefresh,
    access_expires_at: new Date(exp * 1000).toISOString(),
    updated_at: new Date().toISOString(),
  };
  const { error } = await db.from('carelink_links').update({ ...patch, ...(await locked(userId, patch)) }).eq('user_id', userId);
  if (error) throw error;
  return patch;
}

async function refresh(link: Link): Promise<Link> {
  if (!link.refresh_token) throw new Error('reconnect');
  // A refresh token works once: make sure the next one can be stored before using it.
  await key();
  const res = await fetch(link.token_url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': UA },
    body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: link.refresh_token, client_id: link.client_id }),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(res.status === 400 || res.status === 401 || res.status === 403 ? 'reconnect' : `refresh ${res.status}`);
  return { ...link, ...(await saveTokens(link.user_id, JSON.parse(text), link.refresh_token)) };
}

async function fresh(link: Link): Promise<Link> {
  const exp = link.access_expires_at ? Date.parse(link.access_expires_at) : 0;
  return exp - 10 * 60_000 > Date.now() ? link : refresh(link);
}

async function readPump(link: Link): Promise<unknown> {
  const call = (l: Link) =>
    fetch(`${l.cumulus_url}/display/message`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${l.access_token}`,
        Accept: 'application/json, text/plain, */*',
        'Content-Type': 'application/json',
        'User-Agent': UA,
      },
      body: JSON.stringify({ username: l.username, role: l.role === 'carepartner' ? 'carepartner' : 'patient' }),
    });
  let l = await fresh(link);
  let res = await call(l);
  if (res.status === 401 || res.status === 403) {
    l = await refresh(l);
    res = await call(l);
  }
  if (res.status === 204) return {};
  const text = await res.text();
  if (!res.ok) throw new Error(`display ${res.status}`);
  return JSON.parse(text);
}

async function writeStatus(userId: string, s: Partial<CarelinkStatus>) {
  const { error } = await db.from('records').upsert(
    { user_id: userId, store: 'settings', id: 'carelink', data: s, deleted: false, updated_at: new Date().toISOString() },
    { onConflict: 'user_id,store,id' },
  );
  if (error) throw error;
}

/**
 * The pump's events of the last 48 h become log entries. A single event never overwrites
 * an existing id, so one edited or deleted on the phone (a tombstone) stays so. The hourly
 * sums of automatic insulin are rewritten as their hour fills up, unless deleted.
 */
async function writeEvents(userId: string, body: unknown, tz: string, now: number) {
  const events = parseEvents(body, tz, now).filter((e) => Date.parse(e.at) >= now - 48 * 3_600_000);
  if (!events.length) return;
  const mine = () => db.from('records').select('id,data,deleted').eq('user_id', userId).eq('store', 'entry');
  const typed = await mine().eq('deleted', false).is('data->>source', null).gte('data->>at', new Date(now - 49 * 3_600_000).toISOString());
  if (typed.error) throw typed.error;
  const hourly = events.filter(isHourly);
  const stored = hourly.length ? await mine().in('id', hourly.map((e) => e.id)) : { data: [], error: null };
  if (stored.error) throw stored.error;
  const single = withoutManual(events.filter((e) => !isHourly(e)), typed.data.map((r) => r.data as Entry));
  // Stamped with the poll's start: a deletion made meanwhile is newer, so the database keeps it.
  const write = async (list: Entry[], ignoreDuplicates: boolean) => {
    const rows = list.map((e) => ({ user_id: userId, store: 'entry', id: e.id, data: e, deleted: false, updated_at: new Date(now).toISOString() }));
    for (let i = 0; i < rows.length; i += 200) {
      const { error } = await db.from('records').upsert(rows.slice(i, i + 200), { onConflict: 'user_id,store,id', ignoreDuplicates });
      if (error) throw error;
    }
  };
  await write(single, true);
  await write(hourlyToWrite(hourly, stored.data, now), false);
}

/** One poll for one account: new readings become 'cgm' records, pump events 'entry' records. */
async function poll(link: Link) {
  const now = Date.now();
  const body = await readPump(link);
  const readings = parseReadings(body, link.tz, now);
  const since = link.last_reading_at ? Date.parse(link.last_reading_at) : 0;
  const fresh = readings.filter((r) => Date.parse(r.at) > since);
  const stamp = new Date().toISOString();
  for (let i = 0; i < fresh.length; i += 200) {
    const { error } = await db.from('records').upsert(
      fresh.slice(i, i + 200).map((r) => ({
        user_id: link.user_id,
        store: 'cgm',
        id: r.id,
        data: r,
        deleted: false,
        updated_at: stamp,
      })),
      { onConflict: 'user_id,store,id' },
    );
    if (error) throw error;
  }
  await writeEvents(link.user_id, body, link.tz, now);
  const status = parseStatus(body, readings, now, link.tz);
  await writeStatus(link.user_id, status);
  const last = readings[readings.length - 1]?.at ?? link.last_reading_at;
  await db
    .from('carelink_links')
    .update({ status: 'connected', last_error: null, last_fetch_at: status.lastFetch, last_reading_at: last, updated_at: stamp })
    .eq('user_id', link.user_id);
  return fresh.length;
}

async function fail(link: Link, e: unknown) {
  const msg = e instanceof Error ? e.message : String(e);
  console.error('carelink', link.user_id, msg);
  const reconnect = msg === 'reconnect';
  await db.from('carelink_links').update({ status: reconnect ? 'error' : link.status, last_error: msg.slice(0, 300), updated_at: new Date().toISOString() }).eq('user_id', link.user_id);
  if (reconnect) await writeStatus(link.user_id, { status: 'error', error: 'reconnect', lastFetch: new Date().toISOString() });
}

async function pollAll() {
  const { data, error } = await db.from('carelink_links').select('*').eq('status', 'connected');
  if (error) throw error;
  // Without consent to online storage: not read at all (its tokens stay as they are), and nothing marked as failed.
  const may = await mayStoreAmong(db, (data as Link[]).map((l) => l.user_id));
  let added = 0;
  for (const link of data as Link[]) {
    if (!may.has(link.user_id)) continue;
    try {
      added += await poll(await unlock(link));
    } catch (e) {
      await fail(link, e);
    }
  }
  return added;
}

/** A Dexcom or FreeStyle account is connected. */
async function otherSensor(userId: string) {
  const { data, error } = await db.from('sensor_links').select('user_id').eq('user_id', userId).eq('status', 'connected').maybeSingle();
  if (error) throw error;
  return !!data;
}

async function start(userId: string, country: string, lang: string) {
  if (!(await mayStore(db, userId))) return { error: 'consent' };
  // One source of readings at a time (see supabase/functions/sensor).
  if (await otherSensor(userId)) return { error: 'busy' };
  const d = await discover();
  const verifier = random(32);
  const state = random(16);
  const tz = (await db.from('push_subscriptions').select('tz').eq('user_id', userId).limit(1)).data?.[0]?.tz ?? 'Europe/Paris';
  const { error } = await db.from('carelink_links').upsert({
    user_id: userId,
    status: 'pending',
    state,
    verifier,
    token_url: d.tokenUrl,
    client_id: d.clientId,
    audience: d.audience,
    scope: d.scope,
    redirect_uri: d.redirectUri,
    cumulus_url: d.cumulusUrl,
    carelink_url: d.carelinkUrl,
    access_token: null,
    refresh_token: null,
    tz,
    last_error: null,
    last_reading_at: null,
    updated_at: new Date().toISOString(),
  });
  if (error) throw error;
  const q = new URLSearchParams({
    client_id: d.clientId,
    response_type: 'code',
    scope: d.scope,
    redirect_uri: d.redirectUri,
    code_challenge: await sha256(verifier),
    code_challenge_method: 'S256',
    state,
  });
  if (d.audience) q.set('audience', d.audience);
  // Medtronic's sign-in reads these: without a country, its one-time-code step
  // (asked after the password on some accounts) fails with "Oops!".
  q.set('ext-country', country);
  q.set('ui_locales', lang);
  return { url: `${d.authorizeUrl}?${q}` };
}

async function finish(userId: string, redirect: string) {
  const parsed = parseRedirect(redirect ?? '');
  if (!parsed) return { error: 'no-code' };
  const { data } = await db.from('carelink_links').select('*').eq('user_id', userId).maybeSingle();
  const link = data as Link | null;
  if (!link?.verifier) return { error: 'not-started' };
  if (!(await mayStore(db, userId))) return { error: 'consent' };
  if (await otherSensor(userId)) return { error: 'busy' };
  if (parsed.state && link.state && parsed.state !== link.state) return { error: 'state' };
  const res = await fetch(link.token_url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': UA },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      client_id: link.client_id,
      code: parsed.code,
      redirect_uri: link.redirect_uri,
      code_verifier: link.verifier,
    }),
  });
  const text = await res.text();
  if (!res.ok) return { error: 'token' };
  const tokens = await saveTokens(userId, JSON.parse(text), null);
  const claims = jwtClaims(tokens.access_token);
  const details = (claims.token_details ?? {}) as Record<string, string>;
  // users/me says whether this is the patient's own account or a care partner.
  let role = 'patient';
  try {
    const me = await getJson(`${link.carelink_url}/users/me`, { headers: { Authorization: `Bearer ${tokens.access_token}`, 'User-Agent': UA } });
    if (String(me.role ?? '').toUpperCase().startsWith('CARE_PARTNER')) role = 'carepartner';
  } catch (e) {
    console.error('users/me', (e as Error).message);
  }
  const { error } = await db
    .from('carelink_links')
    .update({ status: 'connected', state: null, verifier: null, username: details.preferred_username ?? null, role })
    .eq('user_id', userId);
  if (error) throw error;
  const { data: after } = await db.from('carelink_links').select('*').eq('user_id', userId).single();
  try {
    return { ok: true, readings: await poll(await unlock(after as Link)), role };
  } catch (e) {
    await fail(after as Link, e);
    return { ok: true, readings: 0, role, warning: (e as Error).message.slice(0, 200) };
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  try {
    const secret = Deno.env.get('PUSH_CRON_SECRET');
    if (secret && req.headers.get('x-cron-secret') === secret) return json({ added: await pollAll() });

    const token = req.headers.get('Authorization')?.replace(/^Bearer /, '');
    const { data } = token ? await db.auth.getUser(token) : { data: { user: null } };
    if (!data.user) return json({ error: 'unauthorized' }, 401);
    const body = await req.json().catch(() => ({}));
    if (body.action === 'start') {
      const country = /^[A-Z]{2}$/.test(body.country ?? '') ? body.country : 'FR';
      const lang = /^[a-z]{2}$/.test(body.lang ?? '') ? body.lang : 'fr';
      return json(await start(data.user.id, country, lang));
    }
    if (body.action === 'finish') return json(await finish(data.user.id, body.redirect));
    if (body.action === 'disconnect') {
      await db.from('carelink_links').delete().eq('user_id', data.user.id);
      await db.from('records').update({ deleted: true, data: null, updated_at: new Date().toISOString() }).eq('user_id', data.user.id).eq('store', 'settings').eq('id', 'carelink');
      return json({ ok: true });
    }
    return json({ error: 'unknown action' }, 400);
  } catch (e) {
    console.error(e);
    return json({ error: 'server' }, 500);
  }
});
