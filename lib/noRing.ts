/**
 * Which way out the "will not ring" card offers. The installed app has no
 * notifications of its own yet (lib/push.ts): there, signing in changes nothing.
 * `saved`: the reminder exists, so it is not "once saved".
 */
export function noRingWays({ native, saved, many, step }: { native: boolean; saved?: boolean; many?: boolean; step?: boolean }) {
  const why = step
    ? native ? 'guestNativeStep' : 'guestStep'
    : native
      ? many ? 'guestNativeMany' : 'guestNative'
      : many ? 'guestManyWhy' : saved ? 'guestSavedWhy' : 'guestWhy';
  return { why, signIn: !native } as const;
}
