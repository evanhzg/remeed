// Instant connection, the pure parts: what the server answers (supabase/migrations/20270103000000_connect.sql,
// which holds every rule), what a QR code says, how a position is made coarse, and which step to show.
import { cleanScopes, type Role, type Scope } from './circle';

export type ConnectRequest = {
  id: string;
  /** The other person's name. */
  name: string | null;
  role: Role;
  scopes: Scope[];
  /** ended: refused, ignored, too late or stopped; the server never says which. */
  state: 'asked' | 'accepted' | 'done' | 'ended';
  /** Seconds left to answer, then to type the code. */
  left: number;
  /** The other's account, once connected. */
  person: string | null;
};
export type Available = { token: string; near: boolean; left: number };
export type ConnectState = {
  tag: string | null;
  available: Available | null;
  /** Someone wants to share with me. */
  incoming: ConnectRequest | null;
  /** I asked to share with someone. */
  outgoing: ConnectRequest | null;
};

const obj = (v: unknown): Record<string, unknown> | null => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
const STATES = ['asked', 'accepted', 'done', 'ended'] as const;

function readRequest(v: unknown): ConnectRequest | null {
  const o = obj(v);
  const state = STATES.find((s) => s === o?.state);
  if (!o || typeof o.id !== 'string' || !state) return null;
  return {
    id: o.id,
    name: typeof o.name === 'string' ? o.name : null,
    role: o.role === 'editor' ? 'editor' : 'viewer',
    scopes: cleanScopes(Array.isArray(o.scopes) ? (o.scopes as string[]) : []),
    state,
    left: typeof o.left === 'number' ? o.left : 0,
    person: typeof o.person === 'string' ? o.person : null,
  };
}

/** The server's words, or null when they aren't an answer: a database without this yet. */
export function readConnect(v: unknown): ConnectState | null {
  const o = obj(v);
  if (!o || !('available' in o) || !('incoming' in o) || !('outgoing' in o)) return null;
  const a = obj(o.available);
  return {
    tag: typeof o.tag === 'string' ? o.tag : null,
    available: a && typeof a.token === 'string' ? { token: a.token, near: a.near === true, left: typeof a.left === 'number' ? a.left : 0 } : null,
    incoming: readRequest(o.incoming),
    outgoing: readRequest(o.outgoing),
  };
}

export const isOpen = (r: ConnectRequest | null): r is ConnectRequest & { state: 'asked' | 'accepted' } => !!r && (r.state === 'asked' || r.state === 'accepted');
/** Something is under way: the page asks the server again every 2 seconds. */
export const isWaiting = (s: ConnectState | null) => !!s && (!!s.available || isOpen(s.incoming) || isOpen(s.outgoing));

export type Side = 'sender' | 'receiver';
export type Step = { side: Side; request: ConnectRequest } | { side: 'receiver'; available: Available } | null;

/** Where to pick up, after a reload too: what is under way first, then a result not yet put away. */
export function stepOf(s: ConnectState, away: ReadonlySet<string>): Step {
  if (isOpen(s.incoming)) return { side: 'receiver', request: s.incoming };
  if (isOpen(s.outgoing)) return { side: 'sender', request: s.outgoing };
  if (s.available) return { side: 'receiver', available: s.available };
  if (s.incoming && !away.has(s.incoming.id)) return { side: 'receiver', request: s.incoming };
  if (s.outgoing && !away.has(s.outgoing.id)) return { side: 'sender', request: s.outgoing };
  return null;
}

/* ---------- @tag ---------- */

export const TAG_MAX = 20;
/** As typed in the field: small letters, digits and _, without the @. */
export const typedTag = (v: string) => v.toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, TAG_MAX);
export const validTag = (v: string) => /^[a-z0-9_]{3,20}$/.test(v);

/* ---------- QR code ---------- */

const TOKEN = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export const isToken = (v: unknown): v is string => typeof v === 'string' && TOKEN.test(v);
export const connectLink = (origin: string, token: string) => `${origin.replace(/\/+$/, '')}/connect?with=${token}`;

/** The token in a scanned code; null for any other code. The address itself is never opened.
 * A branch's own site on dev.remeed.fr makes its links in its folder (/b/<slug>/connect, lib/site.ts). */
export function tokenIn(scanned: string): string | null {
  try {
    const url = new URL(scanned.trim());
    const token = url.searchParams.get('with');
    return /^(\/b\/[a-z0-9-]+)?\/connect$/.test(url.pathname.replace(/\/+$/, '')) && isToken(token) ? token : null;
  } catch {
    return null;
  }
}

/* ---------- Nearby ---------- */

/** Three decimals: about 100 m. Done here, before anything is sent. */
export const coarse = (p: { latitude: number; longitude: number }) => ({ lat: Math.round(p.latitude * 1000) / 1000, lon: Math.round(p.longitude * 1000) / 1000 });
/** A phone unsure by more than this would find nobody, or people elsewhere. */
export const VAGUE_M = 500;

/* ---------- Code and time ---------- */

export const typedCode = (v: string) => v.replace(/\D/g, '').slice(0, 6);
/** "123 456", easier to say. */
export const spaced = (code: string) => `${code.slice(0, 3)} ${code.slice(3)}`;
/** 4:05 */
export const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
