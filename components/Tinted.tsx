import { Children, type ReactNode } from 'react';
import { Platform, Pressable, useWindowDimensions, View, type ViewStyle } from 'react-native';
import { useReducedMotion } from '@/components/Gummy';
import { Body, Icon, type IconName, ItemIcon, Mono, Row, usePalette } from '@/components/ui';
import { font, radius, size, space, TINY_BREAKPOINT } from '@/constants/theme';
import { useNarrow } from '@/lib/textScale';
import type { Accent } from '@/lib/goals';
import { tplan } from '@/lib/planText';
import { type Shown, usePlanView } from '@/lib/planView';
import { tintOf } from '@/lib/tint';

// The coloured cards of Plan: a list, a category, a goal. Colours in lib/tint.ts.

/** The colours of an accent, as a card. */
export function useTint(accent?: Accent) {
  return tintOf(usePalette(), accent);
}

/** Behind what a card says: the part of it that is done, from its left side. The card clips it. */
export function Fill({ value, color }: { value: number; color: string }) {
  const reduced = useReducedMotion();
  const part = Math.max(0, Math.min(1, value));
  if (!part) return null;
  const ease = Platform.OS === 'web' && !reduced ? ({ transitionProperty: 'width', transitionDuration: '520ms', transitionTimingFunction: 'cubic-bezier(0.34, 1.3, 0.64, 1)' } as object) : null;
  return <View testID="fill" aria-hidden pointerEvents="none" style={[{ position: 'absolute', left: 0, top: 0, bottom: 0, width: `${part * 100}%`, backgroundColor: color }, ease]} />;
}

/** An icon in a disc of its colour. */
export function Disc({ icon, accent, size: px = 40, color, back }: { icon: string; accent?: Accent; size?: number; color?: string; back?: string }) {
  const c = usePalette();
  const t = useTint(accent);
  return (
    <View style={{ width: px, height: px, borderRadius: radius.pill, backgroundColor: back ?? (accent ? c.surface : c.bgMuted), alignItems: 'center', justifyContent: 'center' }}>
      <ItemIcon name={icon} size={Math.round(px / 2)} color={color ?? t.fg} />
    </View>
  );
}

/** Things side by side: `phone` of them across on a phone, more on a wider screen. All of a row are as tall. */
export function Grid({ phone = 2, children }: { phone?: number; children: ReactNode }) {
  const { width } = useWindowDimensions();
  // Zoomed in or with large text, one across: two would cut their names.
  const tiny = useNarrow(TINY_BREAKPOINT);
  const n = tiny ? 1 : width >= 900 ? phone + 2 : width >= 600 ? phone + 1 : phone;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', margin: -4 }}>
      {Children.toArray(children).map((child, i) => (
        <View key={(child as { key?: string }).key ?? i} style={{ width: `${100 / n}%`, padding: 4 }}>{child}</View>
      ))}
    </View>
  );
}

/** As lines, or as a grid: kept on this device. */
export function GridToggle({ what }: { what: Shown }) {
  const c = usePalette();
  const grid = usePlanView((s) => !!s.grid[what]);
  return (
    <View role="group" aria-label={tplan.view} style={{ flexDirection: 'row', padding: 3, borderRadius: radius.pill, backgroundColor: c.bgMuted }}>
      {([false, true] as const).map((v) => {
        const on = v === grid;
        return (
          <Pressable
            key={String(v)}
            accessibilityRole="button"
            accessibilityLabel={v ? tplan.grid : tplan.rows}
            aria-pressed={on}
            onPress={() => usePlanView.getState().setGrid(what, v)}
            style={{ flexDirection: 'row', gap: 4, minWidth: 48, minHeight: size.tap - 6, paddingHorizontal: space.sm, alignItems: 'center', justifyContent: 'center', borderRadius: radius.pill, backgroundColor: on ? c.surface : 'transparent', boxShadow: on ? c.shadowCard : undefined }}>
            <Icon name={v ? 'grid-outline' : 'list-outline'} size={18} color={on ? c.accentText : c.muted} />
            <Body style={{ fontSize: 13, color: on ? c.accentText : c.muted }}>{v ? tplan.grid : tplan.rows}</Body>
          </Pressable>
        );
      })}
    </View>
  );
}

/** One category of a list, on its own colour. With a `foldKey`, its heading rolls it up. */
export function Block({ title, icon, accent, count, foldKey, style, children }: { title?: string; icon: IconName; accent?: Accent; count: number; foldKey?: string; style?: ViewStyle; children: ReactNode }) {
  const c = usePalette();
  const t = useTint(accent);
  const folded = usePlanView((s) => !!foldKey && !!title && !!s.folded[foldKey]);
  return (
    <View testID="list-block" style={[{ borderRadius: 20, borderWidth: 1, borderColor: t.line, backgroundColor: t.soft, paddingHorizontal: space.md, paddingVertical: title ? space.xs : 0, overflow: 'hidden' }, style]}>
      {title ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={folded ? tplan.unfold(title) : tplan.fold(title)}
          aria-expanded={!folded}
          onPress={() => foldKey && usePlanView.getState().toggle(foldKey)}
          style={{ minHeight: size.tap }}>
          <Row style={{ flex: 1, gap: space.sm }}>
            <Disc icon={icon} accent={accent} size={30} />
            <Body numberOfLines={1} style={{ flex: 1, fontFamily: font.textMedium }}>{title}</Body>
            <Mono style={{ fontSize: 13, color: c.ink2 }}>{count}</Mono>
            <Icon name={folded ? 'chevron-forward' : 'chevron-down'} size={16} color={c.ink2} />
          </Row>
        </Pressable>
      ) : null}
      {folded ? null : children}
    </View>
  );
}
