import { AppState } from 'react-native';

// lib/lifecycle.ts, on a phone. iPhone also says "inactive" for a glance at the notifications:
// only a real trip to the background counts.

let away = AppState.currentState === 'background';
const back = new Set<() => void>();
const left = new Set<() => void>();
AppState.addEventListener('change', (s) => {
  if (s === 'background' && !away) {
    away = true;
    [...left].forEach((f) => f());
  } else if (s === 'active' && away) {
    away = false;
    [...back].forEach((f) => f());
  }
});
const add = (set: Set<() => void>, fn: () => void) => {
  // Its own entry, so that the same function given twice is stopped once at a time.
  const own = () => fn();
  set.add(own);
  return () => void set.delete(own);
};

export const inFront = () => !away;
export const onReturn = (fn: () => void) => add(back, fn);
export const onLeaveApp = (fn: () => void) => add(left, fn);
// The phone doesn't tell without another library: coming back to the app tries again (onReturn).
export const onOnline = (_fn: () => void) => () => undefined;
export const onOffline = (_fn: () => void) => () => undefined;
