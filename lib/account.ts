import { create } from 'zustand';
import { watchSession } from './session';

/**
 * Whether someone is signed in, for what the app shows: without an account, only Plan
 * and Stock. Known at once from the saved session (on the web, in localStorage), then
 * from Supabase. Browser tests open everything with `remeed-test-signed-in`.
 */
const read = (fn: () => boolean): boolean => {
  try {
    return fn();
  } catch {
    return false;
  }
};
const forced = () => read(() => localStorage.getItem('remeed-test-signed-in') === '1');
const saved = () => forced() || read(() => Object.keys(localStorage).some((k) => /^sb-.+-auth-token$/.test(k)));

export const useAccount = create<{ signedIn: boolean }>(() => ({ signedIn: saved() }));

if (typeof window !== 'undefined' && !forced()) {
  watchSession(
    (session) => useAccount.setState({ signedIn: !!session }),
    () => useAccount.setState({ signedIn: true }),
  );
}

export const useSignedIn = () => useAccount((s) => s.signedIn);
