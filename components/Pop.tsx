import { useEffect, useRef, useState } from 'react';
import { Animated, Platform } from 'react-native';
import { useReducedMotion } from '@/components/Gummy';

// The way the + fans its actions out (components/QuickAdd.tsx), for every bubble that pops out of
// something: each springs up from a third of its size, one after the other, a little past its place.

const native = Platform.OS !== 'web';
export const POP_SPRING = { stiffness: 300, damping: 11, mass: 0.9 } as const;
export const POP_STAGGER = 38;

/** Opacity and movement of one bubble: `rise` is how far below its place it starts. */
export function popStyle(v: Animated.Value, rise = 90) {
  return {
    opacity: v.interpolate({ inputRange: [0, 0.4, 1], outputRange: [0, 1, 1] }),
    transform: [
      { translateY: v.interpolate({ inputRange: [0, 1], outputRange: [rise, 0] }) },
      { scaleX: v.interpolate({ inputRange: [0, 1], outputRange: [0.3, 1] }) },
      { scaleY: v.interpolate({ inputRange: [0, 1], outputRange: [0.3, 1] }) },
    ],
  };
}

/** Springs `values` out in `order` (indexes; all by default). */
export function popIn(values: Animated.Value[], order = values.map((_, i) => i), reduced = false) {
  if (reduced) return values.forEach((v) => v.setValue(1));
  Animated.stagger(POP_STAGGER, order.map((i) => Animated.spring(values[i], { toValue: 1, ...POP_SPRING, useNativeDriver: native }))).start();
}

export function popOut(values: Animated.Value[], reduced = false, done?: () => void) {
  Animated.parallel(values.map((v) => Animated.timing(v, { toValue: 0, duration: reduced ? 0 : 120, useNativeDriver: native }))).start(({ finished }) => finished && done?.());
}

/** `n` bubbles that pop in when `open` and out when not; `shown` stays true until they are gone. */
export function usePop(n: number, open: boolean) {
  const reduced = useReducedMotion();
  const values = useRef(Array.from({ length: n }, () => new Animated.Value(0))).current;
  const [shown, setShown] = useState(open);
  useEffect(() => {
    if (open) {
      setShown(true);
      popIn(values, undefined, reduced);
    } else popOut(values, reduced, () => setShown(false));
  }, [open, reduced]);
  return { values, shown };
}
