import { type Href, router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { popIn, popStyle } from '@/components/Pop';
import { Animated, BackHandler, Modal, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useReducedMotion } from '@/components/Gummy';
import { H2, Icon, IconButton, type IconName, useIsDesktop, usePalette } from '@/components/ui';
import { font, radius, size, space } from '@/constants/theme';
import { tg, tnav, tpk } from '@/lib/i18n';
import { useCare, useHasDiabetes } from '@/lib/careStore';
import { tca } from '@/lib/careText';
import { useSignedIn } from '@/lib/account';
import { tfl } from '@/lib/flowText';
import { QUICK_ADD, type QuickAdd, quickAdds } from '@/lib/quickAdd';

const native = Platform.OS !== 'web';
const frost = Platform.OS === 'web' ? ({ backdropFilter: 'blur(14px) saturate(1.4)', WebkitBackdropFilter: 'blur(14px) saturate(1.4)' } as object) : null;

const useActions = () => quickAdds({ diabetes: useHasDiabetes(), checks: useCare((s) => !!s.care?.measures.length), guest: !useSignedIn() });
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
  group: { fontFamily: font.mono, fontSize: 13, letterSpacing: 0.4, marginTop: space.xs },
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
 * Phones: the + opens a small panel above the tab bar, which stays visible and usable: the everyday
 * actions, four to a line, each springing into place, and "Plus" for the rest.
 * Tapping anywhere else, Escape or the back button puts it away.
 */
export function QuickAddFan({ open, onClose, bottom }: { open: boolean; onClose: () => void; bottom: number }) {
  const c = usePalette();
  const reduced = useReducedMotion();
  const [shown, setShown] = useState(open);
  const scrim = useRef(new Animated.Value(0)).current;
  const pills = useRef(QUICK_ADD.map(() => new Animated.Value(0))).current;

  const order = useActions();
  // The everyday actions; the others once asked for, and folded again the next time.
  const [all, setAll] = useState(false);

  useEffect(() => {
    if (open) {
      setShown(true);
      setAll(false);
      if (reduced) {
        scrim.setValue(1);
        pills.forEach((v) => v.setValue(1));
        return;
      }
      Animated.timing(scrim, { toValue: 1, duration: 180, useNativeDriver: native }).start();
      popIn(pills, order.map((a) => QUICK_ADD.indexOf(a)));
    } else {
      Animated.parallel([
        Animated.timing(scrim, { toValue: 0, duration: reduced ? 0 : 140, useNativeDriver: native }),
        ...pills.map((v) => Animated.timing(v, { toValue: 0, duration: reduced ? 0 : 120, useNativeDriver: native })),
      ]).start(({ finished }) => finished && setShown(false));
    }
  }, [open, reduced]);

  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      // Taken here: the page under it stays.
      e.preventDefault();
      onClose();
    };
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
      <View testID="quick-add" role="dialog" aria-label={tnav.quickTitle} pointerEvents="box-none" style={[fan.wrap, { bottom: bottom + 38 }]}>
        <Animated.View style={[fan.panel, { backgroundColor: c.surface, borderColor: c.line, boxShadow: c.shadowRaised, opacity: scrim }]}>
          {order.filter((a) => all || !a.rare).map((a) => (
            <Animated.View key={a.key} style={[fan.cell, popStyle(pills[QUICK_ADD.indexOf(a)], 40)]}>
              <Choice icon={a.icon as IconName} label={labelOf(a)} strong={a.group === 'health'} onPress={() => go(a.href)} />
            </Animated.View>
          ))}
          <View style={fan.cell}>
            <Choice icon={all ? 'chevron-up' : 'ellipsis-horizontal'} label={all ? tfl.less : tfl.more} name={all ? tfl.lessLabel : tfl.moreLabel} expanded={all} onPress={() => setAll(!all)} />
          </View>
        </Animated.View>
      </View>
    </View>
  );
}

/** An icon and its word, four to a line. `name`: what it is called for screen readers, when the word alone isn't enough. */
function Choice({ icon, label, name = label, strong, expanded, onPress }: { icon: IconName; label: string; name?: string; strong?: boolean; expanded?: boolean; onPress: () => void }) {
  const c = usePalette();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={name} aria-expanded={expanded} onPress={onPress} style={({ pressed }) => [fan.choice, pressed && { transform: [{ scale: 0.95 }] }]}>
      <View style={[fan.bubble, { backgroundColor: strong ? c.accentSoft : c.bgMuted }]}>
        <Icon name={icon} size={24} color={strong ? c.accentText : c.ink2} />
      </View>
      <Text numberOfLines={2} style={{ fontFamily: font.textMedium, fontSize: 13, lineHeight: 16, color: c.ink, textAlign: 'center' }}>
        {label}
      </Text>
    </Pressable>
  );
}

const fan = StyleSheet.create({
  wrap: { position: 'absolute', left: space.md, right: space.md, alignItems: 'center' },
  panel: { flexDirection: 'row', flexWrap: 'wrap', width: '100%', maxWidth: 420, padding: space.sm, rowGap: space.xs, borderRadius: radius.xl, borderWidth: 1 },
  cell: { width: '25%' },
  choice: { alignItems: 'center', gap: 6, paddingVertical: space.sm, paddingHorizontal: 2, minHeight: 92 },
  bubble: { width: 48, height: 48, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
});
