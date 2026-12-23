// One notification, once per person, however many runs try it at the same time: writing its key claims
// it. Pure, for supabase/functions/push.

/** Long enough for a slow push service; after that it counts as not taken. */
export const LOUD_TIMEOUT_MS = 10_000;

export type Once<S> = {
  /** Writes the key. false: another run has it, or it went out already. */
  claim: () => Promise<boolean>;
  /** Takes the key back, so that a later run may try again. */
  release: () => Promise<void>;
  /** true: the push service took it. */
  send: (sub: S) => Promise<boolean>;
};

/**
 * How many devices took it. `loud` (a call for help): to all devices at the same time, and the key is
 * taken back when none took it in time, for the next run. As soon as one did, it is never sent again;
 * one that says so late writes the key again.
 */
export async function pushOnce<S>(subs: readonly S[], loud: boolean, on: Once<S>, patience = LOUD_TIMEOUT_MS): Promise<number> {
  if (!(await on.claim())) return 0;
  const one = (s: S) => on.send(s).catch(() => false);
  let sent = 0;
  if (!loud) {
    for (const s of subs) if (await one(s)) sent++;
    return sent;
  }
  let released = false;
  const inTime = (s: S) => {
    let timer: ReturnType<typeof setTimeout>;
    const answer = one(s).then(async (ok) => {
      clearTimeout(timer);
      if (ok && released) await on.claim();
      return ok;
    });
    return Promise.race([answer, new Promise<boolean>((r) => (timer = setTimeout(() => r(false), patience)))]);
  };
  sent = (await Promise.all(subs.map(inTime))).filter(Boolean).length;
  if (!sent) {
    released = true;
    await on.release();
  }
  return sent;
}
