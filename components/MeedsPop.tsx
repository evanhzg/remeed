import { useEffect, useRef, useState } from 'react';
import { Animated, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useReducedMotion } from '@/components/Gummy';
import { MeedMark } from '@/components/MeedMark';
import { popIn, popOut, popStyle } from '@/components/Pop';
import { Body, usePalette } from '@/components/ui';
import { font, radius, space } from '@/constants/theme';
import { t } from '@/lib/i18n';
import { startMeeds, useMeeds } from '@/lib/meedsStore';

const SHOW_MS = 2200;

/** Mounted once at the root: counts the meeds, and lets "+1 meed" pop at the top for a moment. Never in the way of a tap. */
export function MeedsPop() {
  const c = usePalette();
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const gain = useMeeds((s) => s.gain);
  const value = useRef(new Animated.Value(0)).current;
  const [shown, setShown] = useState<number | null>(null);
  useEffect(() => startMeeds(), []);
  useEffect(() => {
    if (!gain) return;
    setShown(gain.n);
    value.setValue(0);
    popIn([value], undefined, reduced);
    const timer = setTimeout(() => popOut([value], reduced, () => setShown(null)), SHOW_MS);
    return () => clearTimeout(timer);
  }, [gain?.key]);
  return (
    <View aria-live="polite" pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: insets.top + space.md, alignItems: 'center' }}>
      {shown ? (
        <Animated.View testID="meeds-pop" style={[{ flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.lg, paddingVertical: space.sm, borderRadius: radius.pill, borderWidth: 1, borderColor: c.line, backgroundColor: c.surface, boxShadow: c.shadowRaised }, popStyle(value, -24)]}>
          <MeedMark size={16} />
          <Body style={{ fontFamily: font.textMedium }}>{t.meeds.gained(shown)}</Body>
        </Animated.View>
      ) : null}
    </View>
  );
}
