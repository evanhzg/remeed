// "Fait" and "Plus tard" from a notification, with the app closed: the push carries a
// short-lived signed token, and the service worker hands it to the reminder-action
// function, which checks it here. Pure (WebCrypto only), unit-tested, run by Deno and Node.
//
// A token is scoped to one account, one reminder, one ring and one device. It expires
// within hours, and is spent on first use (the function records it in push_log). It holds
// ids and a time only: never a title, a dose or any health value.

/** How long a token lives. A ring stops waiting after 4 h (insist.ts), so 6 h is plenty. */
export const TOKEN_TTL_MS = 6 * 3_600_000;
/** Never more than this, whatever the caller asks. */
export const TOKEN_MAX_MS = 12 * 3_600_000;

export type ActionClaims = {
  v: 1;
  /** The account. */
  u: string;
  /** The reminder. */
  r: string;
  /** The ring it answers: its wall-clock day and occurrence ('YYYY-MM-DD', 'YYYY-MM-DD HH:mm'), and its real time (ms). */
  d: string;
  o: string;
  t: number;
  /** The device's push address, hashed (endpointTag). */
  s: string;
  /** What spends it: one ring, every device (push_log key). */
  k: string;
  /** Expiry, epoch ms. */
  exp: number;
};

export type Refusal = 'malformed' | 'forged' | 'expired' | 'device' | 'replay';
export type Verified = { ok: true; claims: ActionClaims } | { ok: false; why: Refusal };

const enc = new TextEncoder();
const dec = new TextDecoder();

export function b64url(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function unb64url(s: string): Uint8Array | null {
  if (!/^[A-Za-z0-9_-]*$/.test(s)) return null;
  try {
    const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4));
    return Uint8Array.from(bin, (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
}

const hmacKey = (secret: string, use: KeyUsage[]) => crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, use);

/**
 * The signing secret: PUSH_ACTION_SECRET when it is set (32 characters or more), otherwise one
 * derived from the service role key (HMAC with a fixed label), so the feature needs no new setup
 * and the service key itself never signs anything.
 */
export async function actionSecret(env: { PUSH_ACTION_SECRET?: string; SUPABASE_SERVICE_ROLE_KEY?: string }): Promise<string | null> {
  const own = env.PUSH_ACTION_SECRET ?? '';
  if (own.length >= 32) return own;
  const base = env.SUPABASE_SERVICE_ROLE_KEY ?? '';
  if (base.length < 32) return null;
  const sig = await crypto.subtle.sign('HMAC', await hmacKey(base, ['sign']), enc.encode('remeed push action token v1'));
  return b64url(new Uint8Array(sig));
}

/** A device's push address, as the token names it: 128 bits of its SHA-256. */
export async function endpointTag(endpoint: string): Promise<string> {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(endpoint)));
  return b64url(d.slice(0, 16));
}

const MAX_TOKEN = 1024;

export async function signAction(secret: string, c: Omit<ActionClaims, 'v' | 'exp'>, now: number, ttl = TOKEN_TTL_MS): Promise<string> {
  const claims: ActionClaims = { v: 1, ...c, exp: now + Math.min(Math.max(0, ttl), TOKEN_MAX_MS) };
  const body = b64url(enc.encode(JSON.stringify(claims)));
  const sig = await crypto.subtle.sign('HMAC', await hmacKey(secret, ['sign']), enc.encode(body));
  return `${body}.${b64url(new Uint8Array(sig))}`;
}

const str = (v: unknown, max: number): v is string => typeof v === 'string' && v.length > 0 && v.length <= max;

function shape(v: unknown): ActionClaims | null {
  const c = v as Partial<ActionClaims> | null;
  if (!c || typeof c !== 'object' || c.v !== 1) return null;
  if (!str(c.u, 64) || !str(c.r, 64) || !str(c.s, 64) || !str(c.k, 200)) return null;
  if (!str(c.d, 10) || !/^\d{4}-\d{2}-\d{2}$/.test(c.d)) return null;
  if (!str(c.o, 16) || !/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(c.o) || !c.o.startsWith(c.d)) return null;
  if (!Number.isFinite(c.t) || !Number.isFinite(c.exp)) return null;
  return c as ActionClaims;
}

/** Signature and expiry. The signature is checked first, in constant time (WebCrypto's verify). */
export async function readAction(secret: string, token: unknown, now: number): Promise<Verified> {
  if (typeof token !== 'string' || token.length > MAX_TOKEN) return { ok: false, why: 'malformed' };
  const [body, sig, extra] = token.split('.');
  if (extra !== undefined || !body || !sig) return { ok: false, why: 'malformed' };
  const sigBytes = unb64url(sig);
  if (!sigBytes || sigBytes.length !== 32) return { ok: false, why: 'malformed' };
  const good = await crypto.subtle.verify('HMAC', await hmacKey(secret, ['verify']), sigBytes as Uint8Array<ArrayBuffer>, enc.encode(body));
  if (!good) return { ok: false, why: 'forged' };
  let claims: ActionClaims | null = null;
  try {
    const raw = unb64url(body);
    claims = raw ? shape(JSON.parse(dec.decode(raw))) : null;
  } catch {
    claims = null;
  }
  if (!claims) return { ok: false, why: 'malformed' };
  // A token that claims to live longer than allowed was never ours to honour.
  if (now >= claims.exp || claims.exp - now > TOKEN_MAX_MS) return { ok: false, why: 'expired' };
  return { ok: true, claims };
}

/**
 * Everything a token must pass before anything is written: its signature and age, the device
 * that sends it (still subscribed, to this very account), and that it was never used.
 * `ownerOf` looks the push address up (push_subscriptions); `spend` records the token and says
 * false when it was already there (push_log's primary key), so two taps can't both count.
 */
export async function redeem(opts: {
  secret: string;
  token: unknown;
  endpoint: unknown;
  now: number;
  ownerOf: (endpoint: string) => Promise<string | null>;
  spend: (userId: string, key: string) => Promise<boolean>;
}): Promise<Verified> {
  const read = await readAction(opts.secret, opts.token, opts.now);
  if (!read.ok) return read;
  const { claims } = read;
  if (!str(opts.endpoint, 2048)) return { ok: false, why: 'device' };
  if ((await endpointTag(opts.endpoint)) !== claims.s) return { ok: false, why: 'device' };
  // Signed out, or notifications turned off, on that device (or everywhere): the token is dead with it.
  if ((await opts.ownerOf(opts.endpoint)) !== claims.u) return { ok: false, why: 'device' };
  if (!(await opts.spend(claims.u, `act:${claims.k}`))) return { ok: false, why: 'replay' };
  return read;
}
