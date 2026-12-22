import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { type Answer, answerOf, CONSENT_VERSION, type ConsentState, readState } from './consent';
import { supabase } from './supabase';

// The person's answer about online storage, as the server last said it. Kept on the device per
// account so that nobody who already answered sees the question flash by; that copy only serves to
// draw the screens. Before sending anything lib/sync.ts asks the server again, and no answer is a no.

/** Not under our `remeed` prefix: a backup must not carry an answer to another device. */
const KEY = 'consent-answer';

/** `checked`: heard from the server since the app opened, not only remembered. */
type State = { userId?: string; state: ConsentState | null; checked: boolean };
export const useConsent = create<State>(() => ({ state: null, checked: false }));

/** undefined: not known (yet). */
export const useAnswer = (): Answer | undefined => useConsent((s) => (s.state ? answerOf(s.state) : undefined));
export const knownAnswer = (userId: string): Answer | undefined => {
  const s = useConsent.getState();
  return s.userId === userId && s.state ? answerOf(s.state) : undefined;
};

/** Called once the account is known: what was last heard about it, if this device kept it. */
export async function recallConsent(userId: string): Promise<void> {
  if (useConsent.getState().userId === userId) return;
  let state: ConsentState | null = null;
  try {
    const kept = JSON.parse((await AsyncStorage.getItem(KEY)) ?? 'null') as { userId?: string; state?: unknown } | null;
    if (kept?.userId === userId) state = readState(kept.state);
  } catch {
    // Unreadable: not known.
  }
  if (useConsent.getState().userId !== userId) useConsent.setState({ userId, state, checked: false });
}

async function keep(userId: string, v: unknown): Promise<ConsentState> {
  const state = readState(v);
  if (!state) throw new Error('consent: unknown answer');
  useConsent.setState({ userId, state, checked: true });
  await AsyncStorage.setItem(KEY, JSON.stringify({ userId, state })).catch(() => undefined);
  return state;
}

export async function forgetConsent() {
  useConsent.setState({ userId: undefined, state: null, checked: false });
  await AsyncStorage.removeItem(KEY);
}

const me = async () => (await supabase.auth.getSession()).data.session?.user.id;

/** Asks the server. Throws when it can't tell. */
export async function askConsent(userId: string): Promise<ConsentState> {
  const { data, error } = await supabase.rpc('consent_state');
  if (error) throw error;
  return keep(userId, data);
}

export async function giveConsent(): Promise<void> {
  const id = await me();
  if (!id) throw new Error('signed out');
  const { data, error } = await supabase.rpc('consent_give', { p_version: CONSENT_VERSION });
  if (error) throw error;
  await keep(id, data);
}

/** The server's part of "no": keeps the answer, deletes everything stored. Only lib/sync.ts calls it, once this device has a copy. */
export async function eraseOnline(userId: string): Promise<ConsentState> {
  const { data, error } = await supabase.rpc('consent_withdraw', { p_version: CONSENT_VERSION });
  if (error) throw error;
  return keep(userId, data);
}

export class ConsentNeeded extends Error {
  constructor() {
    super('consent_required');
  }
}

/** Before anything of one's own is stored online other than by the sync: a push address, a widget, a sensor, an invitation, a message. */
export async function requireConsent(): Promise<void> {
  const id = await me();
  if (!id) throw new Error('signed out');
  if (knownAnswer(id) === 'yes') return;
  if (answerOf(await askConsent(id)) !== 'yes') throw new ConsentNeeded();
}
