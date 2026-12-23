/** Gives a request up after `ms`. By hand: AbortSignal.timeout is missing before Chrome 103 and iOS 16, where calling it would stop what must be sent. */
export function giveUpAfter(ms: number): AbortSignal {
  const c = new AbortController();
  setTimeout(() => c.abort(), ms);
  return c.signal;
}
