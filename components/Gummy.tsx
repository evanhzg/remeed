// The jelly feel of the tab bar and sidebar: a pill that springs from tab to
// tab, icons that squash when tapped and pop when they become active. With
// reduce motion on, nothing moves: only the colours change.
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, type LayoutRectangle, Platform, type StyleProp, type ViewStyle } from 'react-native';

const native = Platform.OS !== 'web';
/** Web: the view keeps a layer of its own, so turning it never repaints what is behind. */
const ownLayer = Platform.OS === 'web' ? ({ willChange: 'transform' } as object) : null;

/** Whether the person asked for less motion (prefers-reduced-motion on the web). */
export function useReducedMotion() {
  // The web knows at once; native answers a moment later.
  const [reduced, setReduced] = useState(() => Platform.OS === 'web' && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  useEffect(() => {
    let live = true;
    AccessibilityInfo.isReduceMotionEnabled().then((v) => live && setReduced(v)).catch(() => undefined);
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduced);
    return () => {
      live = false;
      sub.remove();
    };
  }, []);
  return reduced;
}

/** The icon of a tab. `tap` counts its presses (squash and wobble); becoming `on` pops it. */
export function GummyIcon({ on, tap, children }: { on: boolean; tap: number; children: ReactNode }) {
  const reduced = useReducedMotion();
  const squash = useRef(new Animated.Value(0)).current;
  const pop = useRef(new Animated.Value(1)).current;
  const was = useRef(on);

  useEffect(() => {
    if (!tap || reduced) return;
    Animated.sequence([
      Animated.timing(squash, { toValue: 1, duration: 80, useNativeDriver: native }),
      // Loose enough to overshoot and wobble once or twice.
      Animated.spring(squash, { toValue: 0, stiffness: 420, damping: 11, mass: 1, useNativeDriver: native }),
    ]).start();
  }, [tap]);

  useEffect(() => {
    const became = on && !was.current;
    was.current = on;
    if (!became || reduced) return;
    Animated.sequence([
      Animated.delay(80),
      Animated.timing(pop, { toValue: 1.15, duration: 110, useNativeDriver: native }),
      Animated.spring(pop, { toValue: 1, stiffness: 300, damping: 16, mass: 1, useNativeDriver: native }),
    ]).start();
  }, [on]);

  const scaleX = squash.interpolate({ inputRange: [0, 1], outputRange: [1, 0.85] });
  const scaleY = squash.interpolate({ inputRange: [0, 1], outputRange: [1, 1.1] });
  return (
    <Animated.View style={{ transform: [{ scale: pop }] }}>
      <Animated.View style={{ transform: [{ scaleX }, { scaleY }] }}>{children}</Animated.View>
    </Animated.View>
  );
}

/** The highlight behind the active tab: one view that springs to `target` (measured by the caller). */
export function SlidingPill({ target, style }: { target?: LayoutRectangle; style: StyleProp<ViewStyle> }) {
  const reduced = useReducedMotion();
  const at = useRef(new Animated.ValueXY()).current;
  const size = useRef<{ w: number; h: number; x: number; y: number } | undefined>(undefined);

  useEffect(() => {
    if (!target) return;
    const before = size.current;
    size.current = { w: target.width, h: target.height, x: target.x, y: target.y };
    const to = { x: target.x, y: target.y };
    // First placement, a resize or reduce motion: no travel.
    if (!before || before.w !== target.width || before.h !== target.height || reduced) return at.setValue(to);
    // Low damping: a little past the tab and back, settled in about 350 ms.
    Animated.spring(at, { toValue: to, stiffness: 320, damping: 23, mass: 1, useNativeDriver: native }).start();
  }, [target?.x, target?.y, target?.width, target?.height]);

  if (!target) return null;
  return (
    <Animated.View
      testID="tab-pill"
      pointerEvents="none"
      style={[style, { position: 'absolute', left: 0, top: 0, width: target.width, height: target.height, transform: at.getTranslateTransform() }]}
    />
  );
}

/** The + of the tab bar: turns a quarter-turn into a × while the quick-add fan is open, with a gummy overshoot. */
export function PlusSpin({ open, children }: { open: boolean; children: ReactNode }) {
  const reduced = useReducedMotion();
  const turn = useRef(new Animated.Value(open ? 1 : 0)).current;
  useEffect(() => {
    if (reduced) return turn.setValue(open ? 1 : 0);
    Animated.spring(turn, { toValue: open ? 1 : 0, stiffness: 260, damping: 11, mass: 1, useNativeDriver: native }).start();
  }, [open, reduced]);
  return <Animated.View style={[ownLayer, { transform: [{ rotate: turn.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '135deg'] }) }] }]}>{children}</Animated.View>;
}
