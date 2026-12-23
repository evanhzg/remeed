import { cleanScopes, type Role, type Scope } from './circle';
import { type ConnectState, readConnect } from './connect';
import { connectWords, type ConnectErrorCode } from './connectText';
import { ConsentNeeded, requireConsent } from './consentStore';
import { supabase } from './supabase';

// Instant connection, online: each step is a function of the database, which holds the rules, takes the
// person from the session and answers with where they stand, plus `error` when it refused.

/** unsupported: this database doesn't have it yet. offline: no answer came. */
export class ConnectFailed extends Error {
  constructor(readonly why: 'unsupported' | 'offline') {
    super(why);
  }
}

type Raw = { data: unknown; error: { code?: string } | null };

function answer({ data, error }: Raw): unknown {
  if (!error) return data;
  // PostgREST: no such function. 42501: an account that may not (a dev account outside of dev).
  throw new ConnectFailed(error.code === 'PGRST202' || error.code === '42883' || error.code === '42501' ? 'unsupported' : 'offline');
}

const said = (v: unknown): ConnectErrorCode | undefined => {
  const e = (v as { error?: unknown } | null)?.error;
  return typeof e !== 'string' ? undefined : e in connectWords.fr.errors ? (e as ConnectErrorCode) : 'server';
};

export type Step = { state: ConnectState; error?: ConnectErrorCode; tries?: number; code?: string };

function step(r: Raw): Step {
  const v = answer(r);
  const state = readConnect(v);
  if (!state) throw new ConnectFailed('unsupported');
  const o = v as { tries?: unknown; code?: unknown };
  return { state, error: said(v), ...(typeof o.tries === 'number' ? { tries: o.tries } : {}), ...(typeof o.code === 'string' ? { code: o.code } : {}) };
}

export const connectState = async () => step(await supabase.rpc('connect_state'));
export const endRequest = async (id: string) => step(await supabase.rpc('connect_end', { p_id: id }));
export const setTag = async (tag: string | null) => step(await supabase.rpc('connect_set_tag', { p_tag: tag }));

export type Place = { lat: number; lon: number };

/* ---------- Receiver ---------- */

export const startAvailable = async (at?: Place) => step(await supabase.rpc('connect_start', at ? { p_lat: at.lat, p_lon: at.lon } : {}));
export const stopAvailable = async () => step(await supabase.rpc('connect_stop'));
/** With the code to read out: it is shown this once. */
export const acceptRequest = async (id: string) => step(await supabase.rpc('connect_accept', { p_id: id }));
export const blockSender = async (id: string) => step(await supabase.rpc('connect_block', { p_id: id }));

export type Blocked = { id: string; name: string };
const blockedList = (v: unknown): Blocked[] => (Array.isArray(v) ? (v as Blocked[]) : []);
export const blockedPeople = async () => blockedList(answer(await supabase.rpc('connect_blocked')));
export const unblock = async (id: string) => blockedList(answer(await supabase.rpc('connect_unblock', { p_id: id })));

/* ---------- Sender: their data, so their agreement to online storage ---------- */

export type Found = { token: string; name: string; already: boolean };
export async function findPeople(by: { tag: string } | { token: string } | Place): Promise<{ people: Found[]; error?: ConnectErrorCode }> {
  const args = 'tag' in by ? { p_tag: by.tag } : 'token' in by ? { p_token: by.token } : { p_lat: by.lat, p_lon: by.lon };
  const v = answer(await supabase.rpc('connect_find', args));
  const people = (v as { people?: unknown } | null)?.people;
  return { people: Array.isArray(people) ? (people as Found[]) : [], error: said(v) };
}

/** null: they have not agreed to online storage. */
async function agreed<T>(fn: () => Promise<T>): Promise<T | null> {
  try {
    await requireConsent();
  } catch (e) {
    if (e instanceof ConsentNeeded) return null;
    throw new ConnectFailed('offline');
  }
  return fn();
}
export const askPerson = (token: string, role: Role, scopes: Scope[]) =>
  agreed(async () => step(await supabase.rpc('connect_ask', { p_token: token, p_role: role, p_scopes: cleanScopes(scopes) })));
export const confirmCode = (id: string, code: string) => agreed(async () => step(await supabase.rpc('connect_confirm', { p_id: id, p_code: code })));
