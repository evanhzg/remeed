import { type ReactNode, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Animated, Modal, Platform, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useReducedMotion } from '@/components/Gummy';
import { popStyle, usePop } from '@/components/Pop';
import { Icon, type IconName, usePalette } from '@/components/ui';
import { font, radius, space } from '@/constants/theme';
import { tnav } from '@/lib/i18n';

export type FloatItem = { key: string; icon: IconName; label: string; onPress: () => void; tone?: 'main' | 'danger' };
export type Rect = { x: number; y: number; width: number; height: number };

const native = Platform.OS !== 'web';
const ROW = 48;
const WIDTH = 248;
const EDGE = 12;
const blur = Platform.OS === 'web' ? ({ backdropFilter: 'blur(6px)', WebkitBackdropFilter: 'blur(6px)' } as object) : null;

/**
 * Like a held message in WhatsApp: everything else darkens, the thing held is lifted where it
 * is (`preview`, drawn over `anchor`, its place on screen), and one card of actions pops out
 * under it (above when there is no room). A tap anywhere else closes it.
 */
export function FloatMenu({ open, anchor, side, preview, items, onClose, testID }: { open: boolean; anchor: Rect | null; side: 'left' | 'right'; preview: ReactNode; items: FloatItem[]; onClose: () => void; testID: string }) {
  const c = usePalette();
  const reduced = useReducedMotion();
  const { width: W, height: H } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { values, shown } = usePop(1, open);
  const fade = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(fade, { toValue: open ? 1 : 0, duration: reduced ? 0 : open ? 180 : 140, useNativeDriver: native }).start();
  }, [open, reduced]);
  // Escape closes it, on a computer.
  useEffect(() => {
    if (!open || Platform.OS !== 'web') return;
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      onClose();
    };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [open, onClose]);
  // Kept while it closes, so it shrinks away with its words.
  const kept = useRef({ anchor, preview, items, side });
  if (open && anchor) kept.current = { anchor, preview, items, side };
  const a = kept.current.anchor;
  if (!shown || !a) return null;

  const list = kept.current.items;
  const menuH = list.length * ROW + space.xs * 2;
  const top = insets.top + EDGE;
  const bottom = H - insets.bottom - EDGE;
  // The held thing stays where it was if it can; a tall one is cut, so the actions always fit.
  const ph = Math.min(a.height, Math.max(72, bottom - top - menuH - space.sm));
  const below = a.y + ph + space.sm + menuH <= bottom;
  const py = below ? Math.max(top, a.y) : Math.max(top + menuH + space.sm, Math.min(a.y, bottom - ph));
  const menuTop = below ? py + ph + space.sm : py - space.sm - menuH;
  const left = kept.current.side === 'right' ? Math.max(EDGE, Math.min(a.x + a.width, W - EDGE) - WIDTH) : Math.max(EDGE, Math.min(a.x, W - WIDTH - EDGE));

  const layer = (
    // While it shrinks away, touches already go through to the chat: a quick second hold works.
    <View style={[StyleSheet.absoluteFill, Platform.OS === 'web' && ({ position: 'fixed', zIndex: 1000 } as object), { pointerEvents: open ? 'auto' : 'none' }]}>
      <Animated.View style={[StyleSheet.absoluteFill, { opacity: fade }]}>
        <Pressable testID={`${testID}-away`} accessibilityRole="button" accessibilityLabel={tnav.close} onPress={onClose} style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(6, 8, 18, 0.55)' }, blur]} />
      </Animated.View>
      {/* Not for touching: a tap on it closes, as anywhere else. */}
      <Animated.View
        pointerEvents="none"
        style={{
          position: 'absolute',
          left: a.x,
          top: py,
          width: a.width,
          height: ph,
          overflow: 'hidden',
          opacity: fade,
          transform: [{ scale: fade.interpolate({ inputRange: [0, 1], outputRange: [1, 1.02] }) }],
        }}>
        {kept.current.preview}
      </Animated.View>
      <Animated.View
        testID={testID}
        role="menu"
        style={[
          {
            position: 'absolute',
            top: menuTop,
            left,
            width: WIDTH,
            paddingVertical: space.xs,
            borderRadius: radius.lg,
            backgroundColor: c.surface,
            borderWidth: 1,
            borderColor: c.line,
            boxShadow: c.shadowRaised,
            overflow: 'hidden',
          },
          popStyle(values[0], below ? -24 : 24),
        ]}>
        {list.map((b, i) => (
          <Pressable
            key={b.key}
            accessibilityRole="button"
            accessibilityLabel={b.label}
            onPress={b.onPress}
            style={({ pressed }) => [
              { flexDirection: 'row', alignItems: 'center', gap: space.md, height: ROW, paddingHorizontal: space.md },
              i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line },
              pressed && { backgroundColor: c.bgMuted },
            ]}>
            <Icon name={b.icon} size={20} color={b.tone === 'danger' ? c.danger : b.tone === 'main' ? c.accentText : c.ink2} />
            <Text numberOfLines={1} style={{ flex: 1, fontFamily: font.textMedium, fontSize: 15, color: b.tone === 'danger' ? c.danger : c.ink }}>
              {b.label}
            </Text>
          </Pressable>
        ))}
      </Animated.View>
    </View>
  );
  // On the web, a plain layer over the page (a modal would hold the focus while it closes, so the field
  // an action opens couldn't take it); elsewhere, a modal.
  if (Platform.OS === 'web') return createPortal(layer, document.body);
  return (
    <Modal visible transparent animationType="none" onRequestClose={onClose} statusBarTranslucent>
      {layer}
    </Modal>
  );
}
