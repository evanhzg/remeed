import { create } from 'zustand';
import { SESSION_KEY, storedUser, watchSession } from './session';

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
const savedKey = () => Object.keys(localStorage).find((k) => SESSION_KEY.test(k));
const saved = () => forced() || read(() => !!savedKey());
const savedEmail = (): string | undefined => {
  try {
    return JSON.parse(localStorage.getItem(savedKey()!)!).user?.email;
  } catch {
    return undefined;
  }
};

export const useAccount = create<{ signedIn: boolean; email?: string }>(() => ({ signedIn: saved(), email: savedEmail() }));

if (typeof window !== 'undefined' && !forced()) {
  watchSession(
    (session) => useAccount.setState({ signedIn: !!session, email: session?.user.email }),
    () => {
      useAccount.setState({ signedIn: true });
      // On a phone's own storage there is no localStorage to have read it from.
      void storedUser().then((u) => u && useAccount.setState({ email: u.email }));
    },
  );
}

export const useSignedIn = () => useAccount((s) => s.signedIn);
