import type { UserIdentity } from '@supabase/supabase-js';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import { openAuthSessionAsync } from 'expo-web-browser';
import { Platform } from 'react-native';
import { create } from 'zustand';
import { authOptions, nativeReturn, NO_OPTIONS, type AuthOptions, type ProviderId, returnParams, safeReturn } from './authCore';
import { signingIn } from './signingIn';
import { SUPABASE_KEY, SUPABASE_URL, supabase } from './supabase';

export type { ProviderId } from './authCore';

const BACK_KEY = 'remeed-auth-back';

/** Which ways to sign in the server offers; read once per launch. */
export const useAuthOptions = create<AuthOptions & { loaded: boolean }>(() => ({ ...NO_OPTIONS, loaded: false }));

let loading: Promise<void> | undefined;
export function loadAuthOptions() {
  loading ??= fetch(`${SUPABASE_URL}/auth/v1/settings`, { headers: { apikey: SUPABASE_KEY } })
    .then((r) => (r.ok ? r.json() : null))
    .then((s) => useAuthOptions.setState({ ...authOptions(s), loaded: true }))
    .catch(() => {
      loading = undefined;
      useAuthOptions.setState({ loaded: true });
    });
  return loading;
}

/** Passkeys need a browser that has them (every current one) and a secure page. */
export const passkeysHere = () => Platform.OS === 'web' && typeof window !== 'undefined' && !!window.PublicKeyCredential && window.isSecureContext;

const returnTo = () => {
  if (Platform.OS === 'web') return `${window.location.origin}/auth`;
  const { scheme, extra } = Constants.expoConfig ?? {};
  return nativeReturn({
    scheme: (Array.isArray(scheme) ? scheme[0] : scheme) ?? 'remeed',
    expoGo: Constants.executionEnvironment === ExecutionEnvironment.StoreClient,
    projectId: (extra as { eas?: { projectId?: string } } | undefined)?.eas?.projectId ?? '',
  });
};

/** On a phone, the provider's page opens over the app, which finishes by itself once it closes. */
async function inBrowser(url: string | null | undefined) {
  if (Platform.OS === 'web' || !url) return;
  signingIn.now = true;
  try {
    const r = await openAuthSessionAsync(url, returnTo());
    // Closed before the end: not an error worth a word.
    if (r.type !== 'success') throw Object.assign(new Error('closed'), { name: 'AbortError' });
    await finishSignIn(returnParams(r.url));
  } finally {
    signingIn.now = false;
  }
}

/**
 * Off to the provider's page, then back to /auth, which finishes and returns to `back`.
 * The whole page goes (no pop-up): an installed iPhone app has none. In the iPhone and Android app, a browser opens over it.
 */
export async function signInWith(provider: ProviderId, back = '/') {
  if (Platform.OS === 'web') sessionStorage.setItem(BACK_KEY, safeReturn(back));
  const { data, error } = await supabase.auth.signInWithOAuth({ provider, options: { redirectTo: returnTo(), skipBrowserRedirect: Platform.OS !== 'web' } });
  if (error) throw error;
  await inBrowser(data.url);
}

/** Adds a provider's account to the one signed in, to sign in with either. */
export async function linkWith(provider: ProviderId, back = '/settings/account') {
  if (Platform.OS === 'web') sessionStorage.setItem(BACK_KEY, safeReturn(back));
  const { data, error } = await supabase.auth.linkIdentity({ provider, options: { redirectTo: returnTo(), skipBrowserRedirect: Platform.OS !== 'web' } });
  if (error) throw error;
  await inBrowser(data.url);
}

export async function unlink(identity: UserIdentity) {
  const { error } = await supabase.auth.unlinkIdentity(identity);
  if (error) throw error;
}

export async function identities(): Promise<UserIdentity[]> {
  const { data, error } = await supabase.auth.getUserIdentities();
  if (error) throw error;
  return data.identities;
}

/** Back from a provider: the code in the address becomes a session. Returns where to go next. */
export async function finishSignIn(params: { code?: string; error?: string; error_description?: string }): Promise<string> {
  const back = Platform.OS === 'web' ? safeReturn(sessionStorage.getItem(BACK_KEY)) : '/';
  if (Platform.OS === 'web') sessionStorage.removeItem(BACK_KEY);
  if (params.error || !params.code) throw Object.assign(new Error(params.error_description || params.error || 'no code'), { code: params.error ?? 'no_code' });
  const { error } = await supabase.auth.exchangeCodeForSession(params.code);
  if (error) throw error;
  return back;
}

export async function signInWithPasskey(signal?: AbortSignal, conditional = false) {
  const { error } = await supabase.auth.signInWithPasskey({ options: { signal, mediation: conditional ? 'conditional' : undefined } });
  if (error) throw error;
}

export type Passkey = { id: string; name?: string; created: string; used?: string };

export async function passkeys(): Promise<Passkey[]> {
  const { data, error } = await supabase.auth.passkey.list();
  if (error) throw error;
  return (data ?? []).map((p) => ({ id: p.id, name: p.friendly_name, created: p.created_at, used: p.last_used_at }));
}

export async function addPasskey() {
  const { error } = await supabase.auth.registerPasskey();
  if (error) throw error;
}

export async function removePasskey(id: string) {
  const { error } = await supabase.auth.passkey.delete({ passkeyId: id });
  if (error) throw error;
}

/** The person closed the Face ID or security key prompt: not an error worth a word. */
export const cancelled = (e: unknown) => {
  const n = (e as { name?: string; code?: string; cause?: { name?: string } })?.name ?? '';
  const cause = (e as { cause?: { name?: string } })?.cause?.name ?? '';
  return [n, cause].some((x) => x === 'NotAllowedError' || x === 'AbortError') || (e as { code?: string })?.code === 'ERROR_CEREMONY_ABORTED';
};
