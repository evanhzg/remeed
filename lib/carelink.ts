import { countryCode } from './carelinkParse';
import { requireConsent } from './consentStore';
import { isFr } from './i18n';
import { supabase } from './supabase';
import { syncNow } from './sync';

// Connects the account to Medtronic CareLink through the carelink function,
// which keeps the tokens: the phone only ever sees the status and readings.

async function call<T>(body: object): Promise<T> {
  const { data, error } = await supabase.functions.invoke('carelink', { body });
  if (error) throw error;
  return data as T;
}

/** The CareLink sign-in page for this account (a one-time PKCE login). */
export async function carelinkLoginUrl(): Promise<string> {
  await requireConsent();
  const { url } = await call<{ url?: string }>({ action: 'start', country: countryCode(Intl.DateTimeFormat().resolvedOptions().timeZone, navigator.languages ?? [navigator.language]), lang: isFr ? 'fr' : 'en' });
  if (!url) throw new Error('no url');
  return url;
}

export type FinishResult = { ok?: boolean; readings?: number; error?: 'no-code' | 'not-started' | 'state' | 'token'; warning?: string };

/** Exchanges the pasted com.medtronic.carepartner:/sso?code=… address for access. */
export async function carelinkFinish(redirect: string): Promise<FinishResult> {
  await requireConsent();
  const r = await call<FinishResult>({ action: 'finish', redirect });
  if (r.ok) await syncNow();
  return r;
}

export async function carelinkDisconnect() {
  await call({ action: 'disconnect' });
  await syncNow();
}
