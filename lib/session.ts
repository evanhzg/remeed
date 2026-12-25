import type { Session } from '@supabase/supabase-js';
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
