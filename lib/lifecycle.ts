// The app comes to the front, goes away, gets its network back. The browser says it here;
// lib/lifecycle.native.ts says the same on a phone. Each returns what stops it.

const on = (target: 'document' | 'window', name: string, fn: () => void) => {
  if (typeof document === 'undefined') return () => undefined;
  const t = target === 'document' ? document : window;
  t.addEventListener(name, fn);
  return () => t.removeEventListener(name, fn);
};

/** In front of the person now. */
export const inFront = () => typeof document === 'undefined' || document.visibilityState === 'visible';
/** Back in front. */
export const onReturn = (fn: () => void) => on('document', 'visibilitychange', () => inFront() && fn());
/** Gone behind. */
export const onLeaveApp = (fn: () => void) => on('document', 'visibilitychange', () => !inFront() && fn());
export const onOnline = (fn: () => void) => on('window', 'online', fn);
export const onOffline = (fn: () => void) => on('window', 'offline', fn);
