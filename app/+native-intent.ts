import { signingIn } from '@/lib/signingIn';

/**
 * Links that open the iPhone or Android app. Android gives the return from Google both to the sign-in
 * under way (lib/auth.ts), which finishes it, and here: only one may use its code. When the phone
 * closed the app meanwhile, nobody waits for it any more and app/auth.tsx finishes.
 */
export function redirectSystemPath({ path }: { path: string; initial: boolean }): string {
  // An empty address goes nowhere: the person stays where they were.
  return signingIn.now && /^[a-z-]+:\/\/auth\b/.test(path) ? '' : path;
}
