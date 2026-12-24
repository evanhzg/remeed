/**
 * A font whose download failed stays failed: every icon an empty box until the
 * next launch. It is asked for again once after a while, and once when the
 * network comes back.
 *
 * `check` loads it and rejects if it failed (`document.fonts.load`): Safari
 * leaves a failed face's `status` at "unloaded", so that can't be read instead.
 */
export const RETRY_AFTER_MS = 15_000;

export function retryFailedFont(win: Pick<Window, 'addEventListener'>, check: () => Promise<unknown>, reload: () => Promise<void>): void {
  const retry = () => void check().catch(reload).catch(() => undefined);
  setTimeout(retry, RETRY_AFTER_MS);
  win.addEventListener('online', retry, { once: true });
}
