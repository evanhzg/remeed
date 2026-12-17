import { type Href, router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Animated, BackHandler, Modal, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useReducedMotion } from '@/components/Gummy';
import { H2, Icon, IconButton, type IconName, useIsDesktop, usePalette } from '@/components/ui';
import { font, radius, size, space } from '@/constants/theme';
import { tg, tnav, tpk } from '@/lib/i18n';
import { useCare, useHasDiabetes } from '@/lib/careStore';
import { tca } from '@/lib/careText';
import { QUICK_ADD, type QuickAdd, quickAdds } from '@/lib/quickAdd';

const native = Platform.OS !== 'web';
const frost = Platform.OS === 'web' ? ({ backdropFilter: 'blur(14px) saturate(1.4)', WebkitBackdropFilter: 'blur(14px) saturate(1.4)' } as object) : null;

const useActions = () => quickAdds({ diabetes: useHasDiabetes(), checks: useCare((s) => !!s.care?.measures.length) });
const labelOf = (a: QuickAdd) => (a.key === 'goal' ? tg.quickAdd : a.key === 'pack' ? tpk.quickAdd : a.key === 'check' ? tca.check : tnav[a.key]);

/**
 * The quick-add sheet behind the centre +: health first (a check-in,
 * glucose, insulin, a meal: what the person follows), then a reminder, an appointment, a stock item, a list item, a goal.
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

  const actions = useActions();
  const health = actions.filter((a) => a.group === 'health');
  const organise = actions.filter((a) => a.group === 'organise');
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

          {health.length ? (
            <>
              <GroupLabel>{tnav.groupHealth}</GroupLabel>
              <View style={st.grid}>
                {health.map((a) => (
                  <Tile key={a.key} action={a} strong cols={health.length === 3 ? 3 : 2} onPress={() => go(a.href)} />
                ))}
              </View>
            </>
          ) : null}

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
  const label = labelOf(action);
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

/**
 * Web: the phone draws its status bar itself and the page can't dim it. The scrim
 * starts under the header, so the two keep the same shade while the fan is open.
 */
const fade = `linear-gradient(to bottom, transparent ${size.bar}px, #000 45%)`;
const fadeTop = Platform.OS === 'web' ? ({ maskImage: fade, WebkitMaskImage: fade } as object) : null;

/**
 * Phones: the + fans its actions out above the tab bar, which stays visible and usable.
 * Each action is a pill like the bar's own (frosted, icon in a soft bubble) that springs out of the +
 * in turn; tapping anywhere else, Escape or the back button puts them away.
 */
export function QuickAddFan({ open, onClose, bottom }: { open: boolean; onClose: () => void; bottom: number }) {
  const c = usePalette();
  const reduced = useReducedMotion();
  const [shown, setShown] = useState(open);
  const scrim = useRef(new Animated.Value(0)).current;
  const pills = useRef(QUICK_ADD.map(() => new Animated.Value(0))).current;

  // Nearest the bar first: the health row, then the rest, the way they sit on screen.
  const order = useActions();

  useEffect(() => {
    if (open) {
      setShown(true);
      if (reduced) {
        scrim.setValue(1);
        pills.forEach((v) => v.setValue(1));
        return;
      }
      Animated.timing(scrim, { toValue: 1, duration: 180, useNativeDriver: native }).start();
      Animated.stagger(
        38,
        order.map((a) => Animated.spring(pills[QUICK_ADD.indexOf(a)], { toValue: 1, stiffness: 300, damping: 11, mass: 0.9, useNativeDriver: native })),
      ).start();
    } else {
      Animated.parallel([
        Animated.timing(scrim, { toValue: 0, duration: reduced ? 0 : 140, useNativeDriver: native }),
        ...pills.map((v) => Animated.timing(v, { toValue: 0, duration: reduced ? 0 : 120, useNativeDriver: native })),
      ]).start(({ finished }) => finished && setShown(false));
    }
  }, [open, reduced]);

  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    if (Platform.OS === 'web') document.addEventListener('keydown', key);
    const back = BackHandler.addEventListener('hardwareBackPress', () => (onClose(), true));
    return () => {
      if (Platform.OS === 'web') document.removeEventListener('keydown', key);
      back.remove();
    };
  }, [open, onClose]);

  if (!shown) return null;
  const go = (href: string) => {
    onClose();
    router.push(href as Href);
  };
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      {/* Everything above the bar is "away": a tap there dismisses. */}
      <Animated.View style={[{ position: 'absolute', left: 0, right: 0, top: 0, bottom, backgroundColor: c.scrim, opacity: scrim.interpolate({ inputRange: [0, 1], outputRange: [0, 0.7] }) }, frost, fadeTop]}>
        <Pressable accessibilityRole="button" accessibilityLabel={tnav.close} onPress={onClose} style={{ flex: 1 }} />
      </Animated.View>
      <View testID="quick-add" role="dialog" aria-label={tnav.quickTitle} pointerEvents="box-none" style={[fan.wrap, { bottom: bottom + 34 }]}>
        <View style={fan.cloud} pointerEvents="box-none">
          {[...order].reverse().map((a) => {
            const i = QUICK_ADD.indexOf(a);
            const v = pills[i];
            const label = labelOf(a);
            const health = a.group === 'health';
            return (
              <Animated.View
                key={a.key}
                style={{
                  opacity: v.interpolate({ inputRange: [0, 0.4, 1], outputRange: [0, 1, 1] }),
                  // Springs up out of the + and squashes back, a little past its place.
                  transform: [
                    { translateY: v.interpolate({ inputRange: [0, 1], outputRange: [90, 0] }) },
                    { scaleX: v.interpolate({ inputRange: [0, 1], outputRange: [0.3, 1] }) },
                    { scaleY: v.interpolate({ inputRange: [0, 1], outputRange: [0.3, 1] }) },
                  ],
                }}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={label}
                  onPress={() => go(a.href)}
                  style={({ pressed }) => [fan.pill, frost, { backgroundColor: c.bar, borderColor: c.line, boxShadow: c.shadowRaised }, pressed && { transform: [{ scale: 0.95 }], backgroundColor: c.accentSoft }]}>
                  <View style={[fan.bubble, { backgroundColor: health ? c.accentSoft : c.bgMuted }]}>
                    <Icon name={a.icon as IconName} size={20} color={health ? c.accentText : c.ink2} />
                  </View>
                  <Text numberOfLines={1} style={{ fontFamily: font.textMedium, fontSize: 15, color: c.ink }}>
                    {label}
                  </Text>
                </Pressable>
              </Animated.View>
            );
          })}
        </View>
      </View>
    </View>
  );
}

const fan = StyleSheet.create({
  wrap: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
  cloud: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: space.sm, maxWidth: 380, paddingHorizontal: space.lg },
  pill: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 48, paddingLeft: 6, paddingRight: space.lg, borderRadius: radius.pill, borderWidth: 1 },
  bubble: { width: 36, height: 36, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
});
