// Everything the app asks the server about Meed Tutors and Meedlings (docs/TUTORS.md). Expected refusals come
// back as { error }, to be said in words; `server` is anything else, being offline included. A code is
// never kept on the device, nor written in a log.
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { useMe } from './circleApi';
import { CONSENT_VERSION } from './consent';
import { supabase } from './supabase';
import type { Band } from './tutors';
import { keepTutors, recallTutors, useTutorStore } from './tutorStore';
import { TUTOR_TEXT_VERSION } from './tutorText';

type Refused = { error: string };
export type Answer<T> = T | Refused;
export const refused = (a: unknown): a is Refused => typeof (a as Refused | null)?.error === 'string';

async function ask<T extends object>(call: PromiseLike<{ data: unknown; error: unknown }>): Promise<Answer<T>> {
  try {
    const { data, error } = await call;
    if (error || !data || typeof data !== 'object') return { error: 'server' };
    return data as Answer<T>;
  } catch {
    return { error: 'server' };
  }
}

/* ---------- What is known ---------- */

let asked = 0;
let waiting = 0;
let lastAsk = { userId: '', at: 0 };
/** After something changed: always asked again, and an older answer that comes in late is left aside. */
export async function refreshTutors(userId: string): Promise<void> {
  const mine = ++asked;
  lastAsk = { userId, at: Date.now() };
  waiting++;
  await recallTutors(userId);
  const { data, error } = await Promise.resolve(supabase.rpc('tutors_state')).catch((e: unknown) => ({ data: null, error: e }));
  waiting--;
  if (mine !== asked || useTutorStore.getState().userId !== userId) return;
  if (!error) return keepTutors(userId, data);
  // A server without it yet (PGRST202): closed, as far as anyone can see.
  if ((error as { code?: string }).code === 'PGRST202') return keepTutors(userId, null);
  useTutorStore.setState({ failed: true });
}

/** Several parts of one screen look at once: one question is enough. */
const lookAtTutors = (userId: string) => (lastAsk.userId === userId && Date.now() - lastAsk.at < 2000 && (waiting > 0 || useTutorStore.getState().userId === userId) ? Promise.resolve() : refreshTutors(userId));

/** For the signed-in account: read again each time the screen comes back. */
export function useTutors() {
  const me = useMe();
  const id = me?.id;
  const { userId, value, failed } = useTutorStore();
  const reload = useCallback(async () => {
    if (id) await refreshTutors(id);
  }, [id]);
  useFocusEffect(useCallback(() => void (id && lookAtTutors(id)), [id]));
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const back = () => document.visibilityState === 'visible' && id && void lookAtTutors(id);
    document.addEventListener('visibilitychange', back);
    return () => document.removeEventListener('visibilitychange', back);
  }, [id]);
  return { me, state: id && userId === id ? value : undefined, failed, reload };
}

/** Signed out, on the sign-in form only: whether to offer "J'ai un code". Anything but a clear yes is no. */
export function useTutorsOpen(): boolean {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    let live = true;
    void Promise.resolve(supabase.rpc('tutors_open')).then(({ data }) => live && setOpen(data === true), () => undefined);
    return () => {
      live = false;
    };
  }, []);
  return open;
}

/* ---------- The tutors function: a new account, a phone ---------- */

type Kind = 'phone' | 'child' | 'tutor';
export type Peek = { kind: Kind; tutor: string | null; minor: string | null; handover: boolean; band: Band | null; birth: string | null; expires_at: string };
export type Made = { id: string; code: string; expires_at: string };

async function fn<T extends object>(call: PromiseLike<{ data: unknown; error: unknown }>): Promise<Answer<T>> {
  try {
    const { data, error } = await call;
    if (!error) return data as Answer<T>;
    const said = (await (error as { context?: Response }).context?.json?.().catch(() => null)) as { error?: unknown } | null;
    return { error: typeof said?.error === 'string' ? said.error : 'server' };
  } catch {
    return { error: 'server' };
  }
}

export const createMeedling = (c: { name: string; birth: string; follow: string[]; band: Band }) =>
  fn<Made & { minor: string }>(supabase.functions.invoke('tutors', { body: { action: 'create', name: c.name.trim(), birth: c.birth, follow: c.follow, text: TUTOR_TEXT_VERSION, consent: c.band === 'child' ? CONSENT_VERSION : null } }));
export const peekCode = (code: string) => fn<Peek>(supabase.functions.invoke('tutors', { body: { action: 'peek', code } }));

/** This phone becomes one of the Meedling's: the code is traded for a session, once. */
export async function openMeedling(code: string): Promise<Answer<{ name: string; tutor: string | null; follow: string[] }>> {
  const got = await fn<{ token_hash: string; type: 'magiclink' | 'email'; name: string; tutor: string | null; follow: string[] }>(supabase.functions.invoke('tutors', { body: { action: 'open', code } }));
  if (refused(got)) return got;
  const { error } = await supabase.auth.verifyOtp({ token_hash: got.token_hash, type: got.type }).catch((e: unknown) => ({ error: e }));
  return error ? { error: 'opening' } : { name: got.name, tutor: got.tutor, follow: Array.isArray(got.follow) ? got.follow : [] };
}

/* ---------- The database, for the signed-in person ---------- */

export type CodeState = { status: 'waiting' | 'taken' | 'done' | 'over'; name: string | null; minor: string | null };
type Ok = { ok: true };

export const ageOf = (birth: string) => ask<{ band: Band; age: number }>(supabase.rpc('minor_age', { p_birth: birth }));
export const startLink = (birth: string, band: Band) => ask<Made>(supabase.rpc('child_link_start', { p_birth: birth, p_text: TUTOR_TEXT_VERSION, p_consent: band === 'child' ? CONSENT_VERSION : null }));
/** `end`: signs the other phones out. */
export const phoneCode = (minor: string, end: boolean) => ask<Made>(supabase.rpc('meedling_code', { p_minor: minor, p_end: end }));
export const inviteTutor = (minor: string, handover: boolean) => ask<Made>(supabase.rpc('tutor_invite', { p_minor: minor, p_handover: handover }));
export const acceptCode = (code: string) => ask<{ id: string; confirm: string; until: string }>(supabase.rpc('tutor_code_accept', { p_code: code, p_text: TUTOR_TEXT_VERSION }));
export const confirmCode = (id: string, digits: string) => ask<{ ok: true; minor: string } | { error: string; left?: number }>(supabase.rpc('tutor_code_confirm', { p_id: id, p_digits: digits }));
export const codeState = (id: string) => ask<CodeState>(supabase.rpc('tutor_code_state', { p_id: id }));
export const cancelCode = (id: string) => void Promise.resolve(supabase.rpc('tutor_code_cancel', { p_id: id })).catch(() => undefined);
export const leaveChild = (minor: string) => ask<Ok>(supabase.rpc('tutor_leave', { p_minor: minor }));
/** Under 15, a tutor's answer. A no erases what is online. */
export const answerFor = (minor: string, given: boolean) => ask<Ok>(supabase.rpc('minor_consent', { p_minor: minor, p_given: given, p_version: CONSENT_VERSION, p_text: TUTOR_TEXT_VERSION }));
/** At 15: my own yes, in place of my tutor's. */
export const ownYes = () => ask<Ok>(supabase.rpc('minor_own_yes', { p_version: CONSENT_VERSION }));
/** At 18: whether this former tutor stays, as anyone else in my circle. */
export const answerAdult = (tutor: string, keep: boolean) => ask<Ok>(supabase.rpc('adult_answer', { p_tutor: tutor, p_keep: keep }));

export const askDeletion = (minor: string) => ask<Ok & { from: string }>(supabase.rpc('minor_delete_ask', { p_minor: minor }));
export const cancelDeletion = (minor: string) => ask<Ok>(supabase.rpc('minor_delete_cancel', { p_minor: minor }));
/** The second yes, with the first name typed; then the account goes, and all it holds online. */
export async function deleteMeedling(minor: string, name: string): Promise<Answer<Ok>> {
  const sure = await ask<Ok>(supabase.rpc('minor_delete_confirm', { p_minor: minor, p_name: name }));
  if (refused(sure)) return sure.error === 'name' ? { error: 'mismatch' } : sure;
  return fn<Ok>(supabase.functions.invoke('account', { body: { action: 'delete-minor', confirm: minor } }));
}

/** Why my own account was not deleted, when that is about a minor: 'minor', 'last_tutor', or null for anything else. */
export async function deletionRefusal(e: unknown): Promise<'minor' | 'last_tutor' | null> {
  const said = (await (e as { context?: Response } | null)?.context?.clone?.().json().catch(() => null)) as { error?: unknown } | null;
  return said?.error === 'minor' || said?.error === 'last_tutor' ? said.error : null;
}
