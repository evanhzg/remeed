import { type ComponentRef, type ReactNode, useEffect, useRef } from 'react';
import { Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { H2, IconButton, InSheet, Mono, pressedState, Row, useIsDesktop, useLeaveGuard, usePalette } from '@/components/ui';
import { useKeyboardInset } from '@/components/useKeyboardInset';
import { font, type Palette, radius, size, space } from '@/constants/theme';
import { dateLocale, tg, tnav } from '@/lib/i18n';
import { type Accent, ACCENTS, dueState, type Priority, PRIORITIES, type Step } from '@/lib/goals';
import { useToast } from '@/lib/toast';
import { forgetTyped, typedFields } from '@/lib/useScreenHeading';
import { ToastHost } from '@/components/ToastHost';

export const accentOf = (c: Palette, a: Accent | undefined) => c.goal[a ?? 'blue'] ?? c.goal.blue;

/** "jeu. 17 déc." (the year only when it isn't this one). */
export function fmtDay(day: string, today?: string): string {
  const [y, m, d] = day.split('-').map(Number);
  const sameYear = !today || today.slice(0, 4) === day.slice(0, 4);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString(dateLocale, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    ...(sameYear ? {} : { year: 'numeric' }),
    timeZone: 'UTC',
  });
}

/** "en retard", "aujourd'hui", "demain" or the date. */
export function whenLabel(step: Pick<Step, 'due'>, today: string): string {
  const s = dueState(step, today);
  if (s === 'overdue') return tg.overdue;
  if (s === 'today') return tg.today;
  if (s === 'tomorrow') return tg.tomorrow;
  return step.due ? fmtDay(step.due, today) : '';
}

export function AccentDot({ accent, size: px = 10 }: { accent?: Accent; size?: number }) {
  const c = usePalette();
  return <View aria-hidden style={{ width: px, height: px, borderRadius: px / 2, backgroundColor: accentOf(c, accent) }} />;
}

/** A small "!!" (high), "!" (normal) or "↓" (low); nothing without a priority. */
export function PriorityMark({ priority }: { priority?: Priority }) {
  const c = usePalette();
  if (!priority || priority === 'none') return null;
  const mark = priority === 'high' ? '!!' : priority === 'normal' ? '!' : '↓';
  const color = priority === 'high' ? c.warm : c.muted;
  return (
    <Mono accessibilityLabel={tg.priorityOf(tg.priorities[priority])} style={{ color, fontSize: 13, fontFamily: font.monoMedium }}>
      {mark}
    </Mono>
  );
}

/** Thin bar in the goal's colour; with `segments`, each person's share in their own colour (uncoloured = the goal's). */
export function ProgressBar({ value, accent, segments, height = 4 }: { value: number; accent?: Accent; segments?: { color?: string; frac: number }[]; height?: number }) {
  const c = usePalette();
  const pct = Math.round(Math.max(0, Math.min(1, value)) * 100);
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityLabel={tg.progress(pct)}
      accessibilityValue={{ min: 0, max: 100, now: pct }}
      aria-valuenow={pct}
      aria-valuemin={0}
      aria-valuemax={100}
      style={{ height, borderRadius: radius.pill, backgroundColor: c.bgMuted, overflow: 'hidden', flexDirection: 'row' }}>
      {segments?.length ? (
        segments.map((sg, i) => <View key={i} style={{ height, width: `${Math.max(0, Math.min(sg.frac, 1)) * 100}%`, backgroundColor: sg.color ?? accentOf(c, accent) }} />)
      ) : (
        <View style={{ height, width: `${pct}%`, backgroundColor: accentOf(c, accent) }} />
      )}
    </View>
  );
}

/** Six round swatches, one tap each. */
export function AccentPicker({ value, onChange }: { value: Accent; onChange: (a: Accent) => void }) {
  const c = usePalette();
  return (
    <View style={{ gap: 6 }}>
      <Label>{tg.accent}</Label>
      <Row accessibilityRole="radiogroup" style={{ gap: space.xs, flexWrap: 'wrap' }}>
        {ACCENTS.map((a) => {
          const on = a === value;
          return (
            <Pressable
              key={a}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              aria-checked={on}
              accessibilityLabel={tg.accents[a]}
              onPress={() => onChange(a)}
              style={{ width: size.icon, height: size.icon, alignItems: 'center', justifyContent: 'center' }}>
              <View
                style={{
                  width: 28,
                  height: 28,
                  borderRadius: 14,
                  backgroundColor: accentOf(c, a),
                  borderWidth: on ? 3 : 0,
                  borderColor: c.surface,
                  boxShadow: on ? `0px 0px 0px 2px ${accentOf(c, a)}` : undefined,
                }}
              />
            </Pressable>
          );
        })}
      </Row>
    </View>
  );
}

/** None / low / normal / high as a row of small toggles. */
export function PriorityPicker({ value, onChange }: { value: Priority; onChange: (p: Priority) => void }) {
  return (
    <View style={{ gap: 6 }}>
      <Label>{tg.priority}</Label>
      <Segments options={PRIORITIES.map((p) => ({ key: p, label: tg.priorities[p] }))} value={value} onChange={onChange} />
    </View>
  );
}

/** A compact segmented choice, quiet colours. */
export function Segments<K extends string>({ options, value, onChange }: { options: { key: K; label: string }[]; value: K; onChange: (k: K) => void }) {
  const c = usePalette();
  // Five labels don't fit in equal parts on a phone: each then takes the room it needs.
  const many = options.length > 4;
  return (
    <View style={{ flexDirection: 'row', padding: 3, borderRadius: radius.md, backgroundColor: c.bgMuted, gap: 2 }}>
      {options.map((o) => {
        const on = o.key === value;
        return (
          <Pressable
            key={o.key}
            accessibilityRole="button"
            {...pressedState(on)}
            onPress={() => onChange(o.key)}
            style={{ flexGrow: 1, flexShrink: 1, flexBasis: many ? 'auto' : 0, minHeight: size.icon, alignItems: 'center', justifyContent: 'center', borderRadius: radius.md - 3, backgroundColor: on ? c.surface : 'transparent', paddingHorizontal: 4 }}>
            <Text numberOfLines={1} style={{ fontFamily: on ? font.textMedium : font.text, fontSize: many ? 13 : 14, color: on ? c.ink : c.muted }}>
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Label({ children }: { children: ReactNode }) {
  const c = usePalette();
  return <Mono style={{ fontSize: 13, color: c.muted }}>{children}</Mono>;
}

/**
 * A bottom sheet (a centred card on desktop): closes on the scrim, the × or
 * Escape; scrolls when taller than the screen and stays above the keyboard.
 */
export function Sheet({ open, title, onClose, children, testID, guarded }: { open: boolean; title: string; onClose: () => void; children: ReactNode; testID?: string; /** `onClose` asks by itself. */ guarded?: boolean }) {
  const c = usePalette();
  const desk = useIsDesktop();
  const insets = useSafeAreaInsets();
  const keyboard = useKeyboardInset();
  const bottom = Platform.OS === 'web' ? (`max(env(safe-area-inset-bottom), ${space.lg}px)` as unknown as number) : Math.max(insets.bottom, space.lg);
  // A message shown while it is open has to be in it.
  useEffect(() => {
    if (!open) return;
    useToast.setState((s) => ({ sheets: s.sheets + 1 }));
    return () => useToast.setState((s) => ({ sheets: s.sheets - 1 }));
  }, [open]);
  // Web: Escape, the × and a tap outside ask first while a field of the sheet holds typed words.
  const box = useRef<ComponentRef<typeof View>>(null);
  const { leave, dialog } = useLeaveGuard(true);
  const close = () => (!guarded && typedFields(box.current).length ? leave(onClose) : onClose());
  const saved = (e: { target: unknown }) => {
    if ((e.target as HTMLElement).closest?.('[data-testid="save-button"]')) forgetTyped(typedFields(box.current));
  };
  return (
    <Modal visible={open} transparent animationType={desk ? 'fade' : 'slide'} onRequestClose={close} statusBarTranslucent>
      <View style={{ flex: 1, justifyContent: desk ? 'center' : 'flex-end', paddingBottom: keyboard }}>
        <Pressable accessibilityRole="button" accessibilityLabel={tnav.close} onPress={close} style={[StyleSheet.absoluteFill, { backgroundColor: c.scrim }]} />
        <View
          ref={box}
          {...(Platform.OS === 'web' && ({ onClickCapture: saved } as object))}
          accessibilityViewIsModal
          aria-modal
          role="dialog"
          aria-label={title}
          testID={testID}
          style={[
            st.sheet,
            { backgroundColor: c.surface, borderColor: c.line, boxShadow: c.shadowRaised },
            desk ? st.desk : [st.phone, { paddingBottom: bottom }],
          ]}>
          {!desk && <View style={[st.handle, { backgroundColor: c.lineDefault }]} />}
          <Row style={{ justifyContent: 'space-between', gap: space.sm }}>
            <H2 accessibilityRole="header" numberOfLines={2} style={{ flex: 1, fontSize: 20 }}>
              {title}
            </H2>
            <IconButton icon="close" label={tnav.close} onPress={close} tone="ghost" />
          </Row>
          {/* Out to the edges of the sheet: a scroller cuts the shadow of a highlighted button. */}
          <ScrollView style={{ flexGrow: 0, marginHorizontal: -space.lg }} contentContainerStyle={{ gap: space.lg, paddingHorizontal: space.lg, paddingBottom: space.lg }} keyboardShouldPersistTaps="handled">
            <InSheet.Provider value>{children}</InSheet.Provider>
          </ScrollView>
          {/* Inside the dialog: screen readers ignore what is outside it. */}
          {open ? <ToastHost inSheet /> : null}
          {dialog}
        </View>
      </View>
    </Modal>
  );
}

const st = StyleSheet.create({
  sheet: { borderWidth: 1, paddingHorizontal: space.lg, paddingTop: space.sm, gap: space.md, maxHeight: '92%' },
  phone: { borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, borderBottomWidth: 0 },
  desk: { borderRadius: radius.xl, width: '100%', maxWidth: 520, alignSelf: 'center', padding: space.lg },
  handle: { width: 40, height: 5, borderRadius: radius.pill, alignSelf: 'center' },
});
