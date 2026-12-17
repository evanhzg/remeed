import { type Href, router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Modal, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { H2, Icon, IconButton, type IconName, useIsDesktop, usePalette } from '@/components/ui';
import { font, radius, size, space } from '@/constants/theme';
import { tg, tnav, tpk } from '@/lib/i18n';
import { QUICK_ADD, type QuickAdd } from '@/lib/quickAdd';

const native = Platform.OS !== 'web';

/** Whether the person asked for less motion (prefers-reduced-motion on the web). */
function useReducedMotion() {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    let live = true;
    AccessibilityInfo.isReduceMotionEnabled().then((v) => live && setReduced(v)).catch(() => undefined);
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduced);
    return () => {
      live = false;
      sub?.remove();
    };
  }, []);
  return reduced;
}

/**
 * The quick-add sheet behind the centre +: diabetes entries first (glucose,
 * insulin, a meal), then a reminder, an appointment, a stock item, a list item, a goal.
 * Slides up from the bottom (a centred card on desktop), closes on the scrim,
 * the × or Escape.
 */
export function QuickAddSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const c = usePalette();
  const desk = useIsDesktop();
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const anim = useRef(new Animated.Value(0)).current;
  const [shown, setShown] = useState(open);

  useEffect(() => {
    if (open) setShown(true);
    Animated.timing(anim, { toValue: open ? 1 : 0, duration: reduced ? 0 : open ? 240 : 160, useNativeDriver: native }).start(({ finished }) => {
      if (finished && !open) setShown(false);
    });
  }, [open, reduced, anim]);

  const go = (href: string) => {
    onClose();
    // Closed first, so the back gesture of the new screen returns to the tab, not the sheet.
    setShown(false);
    router.push(href as Href);
  };

  const health = QUICK_ADD.filter((a) => a.group === 'health');
  const organise = QUICK_ADD.filter((a) => a.group === 'organise');
  const bottom = Platform.OS === 'web' ? (`max(env(safe-area-inset-bottom), ${space.lg}px)` as unknown as number) : Math.max(insets.bottom, space.lg);

  return (
    <Modal visible={shown} transparent animationType="none" onRequestClose={onClose} statusBarTranslucent>
      <View style={{ flex: 1, justifyContent: desk ? 'center' : 'flex-end' }}>
        <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: c.scrim, opacity: anim }]}>
          <Pressable accessibilityRole="button" accessibilityLabel={tnav.close} onPress={onClose} style={{ flex: 1 }} />
        </Animated.View>
        <Animated.View
          accessibilityViewIsModal
          aria-modal
          role="dialog"
          aria-label={tnav.quickTitle}
          testID="quick-add"
          style={[
            st.sheet,
            {
              backgroundColor: c.surface,
              borderColor: c.line,
              boxShadow: c.shadowRaised,
              paddingBottom: bottom,
              opacity: desk ? anim : 1,
              transform: [{ translateY: anim.interpolate({ inputRange: [0, 1], outputRange: [desk ? 24 : 420, 0] }) }],
            },
            desk ? st.sheetDesk : st.sheetPhone,
          ]}>
          {!desk && <View style={[st.handle, { backgroundColor: c.lineDefault }]} />}
          <View style={st.head}>
            <H2 accessibilityRole="header">{tnav.quickTitle}</H2>
            <IconButton icon="close" label={tnav.close} onPress={onClose} tone="ghost" />
          </View>

          <GroupLabel>{tnav.groupHealth}</GroupLabel>
          <View style={st.grid}>
            {health.map((a) => (
              <Tile key={a.key} action={a} strong cols={3} onPress={() => go(a.href)} />
            ))}
          </View>

          <GroupLabel>{tnav.groupOrganise}</GroupLabel>
          <View style={st.grid}>
            {organise.map((a) => (
              <Tile key={a.key} action={a} cols={2} onPress={() => go(a.href)} />
            ))}
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
}

function GroupLabel({ children }: { children: string }) {
  const c = usePalette();
  return <Text style={[st.group, { color: c.muted }]}>{children}</Text>;
}

function Tile({ action, strong, cols, onPress }: { action: QuickAdd; strong?: boolean; cols: number; onPress: () => void }) {
  const c = usePalette();
  const label = action.key === 'goal' ? tg.quickAdd : action.key === 'pack' ? tpk.quickAdd : tnav[action.key];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [
        st.tile,
        cols === 3 ? st.tile3 : st.tile2,
        strong
          ? { backgroundColor: pressed ? c.accentSoft : c.bg, borderColor: c.line }
          : { backgroundColor: pressed ? c.bgMuted : c.bg, borderColor: c.line, flexDirection: 'row', alignItems: 'center' },
        pressed && { transform: [{ scale: 0.98 }] },
      ]}>
      <View style={[st.tileIcon, { backgroundColor: strong ? c.accent : c.surface, borderColor: c.line, borderWidth: strong ? 0 : 1 }]}>
        <Icon name={action.icon as IconName} size={20} color={strong ? c.onAccent : c.ink} />
      </View>
      <Text numberOfLines={2} style={[st.tileLabel, { color: c.ink }, !strong && { flex: 1 }]}>
        {label}
      </Text>
    </Pressable>
  );
}

const st = StyleSheet.create({
  sheet: { borderWidth: 1, paddingHorizontal: space.lg, paddingTop: space.sm, gap: space.sm },
  sheetPhone: { borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, borderBottomWidth: 0 },
  sheetDesk: { borderRadius: radius.xl, width: '100%', maxWidth: 520, alignSelf: 'center', paddingTop: space.lg },
  handle: { width: 40, height: 5, borderRadius: radius.pill, alignSelf: 'center', marginBottom: space.xs },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  group: { fontFamily: font.mono, fontSize: 11, letterSpacing: 1.8, textTransform: 'uppercase', marginTop: space.xs },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  tile: { borderWidth: 1, borderRadius: radius.lg, padding: space.md, gap: space.sm, minHeight: size.tap + 8 },
  tile3: { flexBasis: '30%', flexGrow: 1, minHeight: 96, justifyContent: 'space-between' },
  tile2: { flexBasis: '45%', flexGrow: 1 },
  tileIcon: { width: 38, height: 38, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  tileLabel: { fontFamily: font.textMedium, fontSize: 15, lineHeight: 19 },
});
