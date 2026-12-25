import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Session, User } from '@supabase/supabase-js';
import { supabase } from './supabase';

/**
 * Who is signed in, as it changes. No session in hand is not signed out: with no network and an expired
 * token, Supabase gives none, with an error, and the session stays on the device. `set(null)` is only said
 * when it is really gone; `unreachable` when it can't be renewed for now.
 */
export function watchSession(set: (session: Session | null) => void, unreachable: () => void = () => undefined) {
  return supabase.auth.onAuthStateChange((event, session) => {
    if (session || event === 'SIGNED_OUT') return set(session);
    // Not from inside the callback: getSession() would wait on it.
    setTimeout(() => void supabase.auth.getSession().then(({ data, error }) => (error ? unreachable() : set(data.session))), 0);
  }).data.subscription;
}

/** Where Supabase keeps the session on the device. */
export const SESSION_KEY = /^sb-.+-auth-token$/;

/** Who the kept session says is signed in: read without the network, which getSession() needs once the token has expired. */
export async function storedUser(): Promise<User | undefined> {
  try {
    const key = (await AsyncStorage.getAllKeys()).find((k) => SESSION_KEY.test(k));
    return key ? (JSON.parse((await AsyncStorage.getItem(key)) ?? 'null') as Session | null)?.user : undefined;
  } catch {
    return undefined;
  }
}
