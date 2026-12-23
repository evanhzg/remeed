// The token in a "Tout va bien ?" notification: lets that one device say the question arrived, and
// answer it with the app closed. Same key as lib/actionToken.ts, but signed under a label of its own,
// so neither kind ever passes for the other. Ids only, no health value. Answering twice changes
// nothing (public.checkin_answer_as), so it isn't spent.
import { b64url, endpointTag, unb64url } from './actionToken';

export const CHECKIN_TTL_MS = 12 * 3_600_000;
export type CheckinClaims = { /** The account asked. */ u: string; /** The question. */ q: string; /** The device (endpointTag). */ s: string; exp: number };

const LABEL = 'remeed checkin v1.';
const enc = new TextEncoder();
const key = (secret: string, use: KeyUsage[]) => crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, use);

export async function signCheckin(secret: string, c: { u: string; q: string; endpoint: string }, now: number): Promise<string> {
  const claims: CheckinClaims = { u: c.u, q: c.q, s: await endpointTag(c.endpoint), exp: now + CHECKIN_TTL_MS };
  const body = b64url(enc.encode(JSON.stringify(claims)));
  return `${body}.${b64url(new Uint8Array(await crypto.subtle.sign('HMAC', await key(secret, ['sign']), enc.encode(LABEL + body))))}`;
}

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

/** null: forged, expired, or from another device. */
export async function readCheckin(secret: string, token: unknown, endpoint: unknown, now: number): Promise<CheckinClaims | null> {
  if (typeof token !== 'string' || token.length > 1024 || typeof endpoint !== 'string' || !endpoint || endpoint.length > 2048) return null;
  const [body, sig, extra] = token.split('.');
  const bytes = sig ? unb64url(sig) : null;
  if (!body || extra !== undefined || bytes?.length !== 32) return null;
  if (!(await crypto.subtle.verify('HMAC', await key(secret, ['verify']), bytes as Uint8Array<ArrayBuffer>, enc.encode(LABEL + body)))) return null;
  try {
    const c = JSON.parse(new TextDecoder().decode(unb64url(body)!)) as CheckinClaims;
    if (!UUID.test(c.u) || !UUID.test(c.q) || !Number.isFinite(c.exp) || now >= c.exp || c.exp - now > CHECKIN_TTL_MS) return null;
    return c.s === (await endpointTag(endpoint)) ? c : null;
  } catch {
    return null;
  }
}
