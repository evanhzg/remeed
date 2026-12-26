import Ionicons from '@expo/vector-icons/Ionicons';
import { type Href, router } from 'expo-router';
import { tes } from '@/lib/estimateText';
import { RULES, readAmount } from '@/lib/input';
import { Children, type ComponentProps, type ComponentRef, createContext, isValidElement, type ReactNode, type Ref, useCallback, useContext, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from 'react';
import {
  Keyboard,
  Modal,
  Platform,
  Pressable,
  type PressableProps,
  ScrollView,
  StyleSheet,
  Text,
  type TextProps,
  TextInput,
  type TextInputProps,
  useWindowDimensions,
  View,
  type ViewProps,
} from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Backdrop, type Tint } from '@/components/Backdrop';
import { Prop3D } from '@/components/Prop3D';
import { flowCard, flowPage, useFlow } from '@/components/useFlow';
import { useKeyboardInset } from '@/components/useKeyboardInset';
import { PATHS } from '@/lib/iconPaths';
import { footerLift } from '@/lib/keyboard';
import { useColorScheme } from '@/components/useColorScheme';
import { DESKTOP_BREAKPOINT, WIDE_BREAKPOINT, font, paletteOf, radius, size, space, type Palette } from '@/constants/theme';
import { usePaint } from '@/lib/designStore';
import type { Range } from '@/lib/diabetes';
import { isDirty } from '@/lib/dirty';
import { InDrop, leaveWith } from '@/lib/dropStore';
import { num, tnav, tsb, tsv, unitFor } from '@/lib/i18n';
import { say } from '@/lib/announce';
import { useEscape, useScreenHeading } from '@/lib/useScreenHeading';
import type { Level } from '@/lib/predict';
import type { SceneId } from '@/lib/scene3d';
import { useToast } from '@/lib/toast';
import { useWideLayout } from '@/lib/useSideways';
import { useNarrow, useTextScale } from '@/lib/textScale';

export type IconName = ComponentProps<typeof Ionicons>['name'];

export function usePalette(): Palette {
  return paletteOf(usePaint(), useColorScheme());
}

export function useIsDesktop() {
  return useWideLayout(DESKTOP_BREAKPOINT);
}

/** A large computer window, large text allowed for. */
export function useIsWide() {
  const desk = useIsDesktop();
  const narrow = useNarrow(WIDE_BREAKPOINT);
  return desk && !narrow;
}

/**
 * The width a page's column has for its words: the window less the sidebar and margins, up to `max`,
 * in default-size text (lib/textScale.ts). What goes side by side is decided on this, not on the window.
 */
export function useContentWidth(max: number = size.maxContent) {
  const { width } = useWindowDimensions();
  const desk = useIsDesktop();
  return Math.min(width - (desk ? size.sidebar + 2 * space.xxl : 2 * space.lg), max) / useTextScale();
}

/** Cards of one kind: as many columns as there is room for, one when there isn't room for two. */
export function CardGrid({ children, max }: { children: ReactNode; max?: number }) {
  const desk = useIsDesktop();
  const wide = useIsWide();
  const content = useContentWidth(max ?? (wide ? size.wideContent : size.maxContent));
  const columns = !desk ? 1 : content >= 1100 ? 3 : content >= 560 ? 2 : 1;
  // An equal share of the row, gaps taken out: the last column ends on the edge. A short last row keeps the same width.
  const width = (Platform.OS === 'web' ? `calc((100% - ${space.sm * (columns - 1)}px) / ${columns})` : columns === 3 ? '32%' : '48%') as `${number}%`;
  return (
    <View testID="card-grid" style={{ gap: space.sm, ...(columns > 1 ? { flexDirection: 'row', flexWrap: 'wrap' } : {}) }}>
      {Children.map(children, (child) => (child ? <View style={columns > 1 ? { width } : undefined}>{child}</View> : child))}
    </View>
  );
}

export function levelColors(p: Palette, level: Level) {
  if (level === 'now') return { fg: p.danger, bg: p.dangerSoft };
  if (level === 'soon') return { fg: p.warn, bg: p.warnSoft };
  return { fg: p.success, bg: p.successSoft };
}

/** A shape for each level, so that "act now" and "soon" differ without their colours. */
export const LEVEL_ICON = { now: 'warning', soon: 'time', ok: 'ellipse-outline' } as const satisfies Record<Level, IconName>;

/** Glucose range as a level: low and very high are red, high amber, in range green. */
export function rangeLevel(range: Range): Level {
  if (range === 'in') return 'ok';
  if (range === 'high') return 'soon';
  return 'now';
}

/**
 * A toggle's state for screen readers. react-native-web ignores
 * accessibilityState, so the web gets aria-pressed (a "toggle button, pressed")
 * and native keeps accessibilityState.selected.
 */
export function pressedState(on: boolean) {
  return { accessibilityState: { selected: on }, 'aria-pressed': on } as { accessibilityState: { selected: boolean } };
}

/** Back from a modal or a pushed screen; a deep link with no history goes to `fallback`. */
export const goBack = (fallback: Href = '/') => leaveWith(() => (router.canGoBack() ? router.back() : router.replace(fallback)));

/* ---------- Icons ---------- */

/** An icon glyph: decorative, so screen readers skip it (the control carries the label). */
export function Icon(p: ComponentProps<typeof Ionicons>) {
  // A drawing, not a word: it keeps its size when the text grows (px, past lib/rnwUnits.js).
  const fixed = Platform.OS === 'web' ? [{ fontSize: `${p.size ?? 12}px` as unknown as number }, p.style] : p.style;
  return <Ionicons aria-hidden accessibilityElementsHidden importantForAccessibility="no" {...p} style={fixed} />;
}

/**
 * A thing's icon, drawn in gray: one of lib/icons' drawings, or an Ionicons name saved before them.
 * Decorative: the row or button around it says what it is.
 */
export function ItemIcon({ name, size = 22, color }: { name?: string; size?: number; color?: string }) {
  const c = usePalette();
  const tint = color ?? c.ink2;
  if (name && name in PATHS) {
    return (
      <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={tint} strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden pointerEvents="none">
        <Path d={PATHS[name]} />
      </Svg>
    );
  }
  if (name && name in Ionicons.glyphMap) return <Icon name={name as IconName} size={size} color={tint} />;
  return null;
}

/* ---------- Text ---------- */

type TxtProps = TextProps & { color?: string };

/** A heading's depth for screen readers (web: h1, h2, h3). */
export const level = (n: 1 | 2 | 3) => ({ 'aria-level': n }) as object;

export function Title({ style, color, ...p }: TxtProps) {
  const c = usePalette();
  const desk = useIsDesktop();
  return (
    <Text
      accessibilityRole="header"
      {...level(1)}
      style={[s.title, { color: color ?? c.ink, fontSize: desk ? 44 : 34, lineHeight: desk ? 48 : 38 }, style]}
      {...p}
    />
  );
}

export function H2({ style, color, ...p }: TxtProps) {
  const c = usePalette();
  return <Text accessibilityRole="header" {...level(2)} style={[s.h2, { color: color ?? c.ink }, style]} {...p} />;
}

export function Body({ style, color, ...p }: TxtProps) {
  const c = usePalette();
  return <Text style={[s.body, { color: color ?? c.ink }, style]} {...p} />;
}

export function Muted({ style, ...p }: TxtProps) {
  const c = usePalette();
  return <Body style={[{ color: c.muted, fontSize: 14 }, style]} {...p} />;
}

export function Mono({ style, color, ...p }: TxtProps) {
  const c = usePalette();
  return <Text style={[s.mono, { color: color ?? c.ink }, style]} {...p} />;
}

/** A big tabular number (glucose, counts): mono, tight, one size per role. */
export function Display({ style, color, big, ...p }: TxtProps & { big?: boolean }) {
  const c = usePalette();
  return <Text style={[big ? s.displayBig : s.display, { color: color ?? c.ink }, style]} {...p} />;
}

/** A word highlighted in the accent: rounded block behind white text. */
export function Mark({ children }: { children: ReactNode }) {
  const c = usePalette();
  return <Text style={{ backgroundColor: c.accent, color: c.onAccent, borderRadius: radius.sm }}> {children} </Text>;
}

/* ---------- Layout ---------- */

/** Content has scrolled under the pinned header. */
const Scrolled = createContext(false);

/** Frosted bar on the web (content scrolls under it); react-native-web passes it through. */
const frost = Platform.OS === 'web' ? ({ backdropFilter: 'blur(18px) saturate(1.4)', WebkitBackdropFilter: 'blur(18px) saturate(1.4)' } as object) : null;
/** The pinned header on the web: its blur, colour and line ease in as the page scrolls under it. */
const headerFade = (on: boolean) =>
  ({
    backdropFilter: on ? 'blur(18px) saturate(1.4)' : 'blur(0px)',
    WebkitBackdropFilter: on ? 'blur(18px) saturate(1.4)' : 'blur(0px)',
    transitionProperty: 'background-color, border-color, backdrop-filter, -webkit-backdrop-filter',
    transitionDuration: '260ms',
    transitionTimingFunction: 'ease-out',
  }) as object;

/** About the height of the undo toast (components/UndoToast.tsx). */
const TOAST_ROOM = 72;

/**
 * A screen's scaffold. A TopBar or PageHeader given as a direct child is pinned
 * above the content, which scrolls under it. The bar has a fixed height, so
 * nothing jumps.
 */
export function Screen({ children, scroll = true, footer: dock, stickToEnd, tint, aside, spread }: {
  children: ReactNode;
  scroll?: boolean;
  /** Pinned to the bottom like a SaveBar: a chat's message field, say. */
  footer?: ReactNode;
  /** Opens at the end and follows what is added there, unless scrolled up (a chat). */
  stickToEnd?: boolean;
  /** Today's glow in the colour of the last reading (lib/rangeTint.ts). */
  tint?: Tint | null;
  /** Stays on the left edge, under the header; the page flows around it as it scrolls (components/TodayBubbles.tsx, components/useFlow.ts). */
  aside?: ReactNode;
  /** On a large window the page takes more than the usual column (Today, Stock). */
  spread?: boolean;
}) {
  const c = usePalette();
  const wide = useIsWide();
  const insets = useSafeAreaInsets();
  const desk = useIsDesktop();
  const [scrolled, setScrolled] = useState(false);
  const [footerH, setFooterH] = useState(0);
  // The header is as high as its words: larger text or a narrow screen puts them on more lines.
  const [barH, setBarH] = useState<number>(size.bar);
  const tabBar = useContext(TabBarHeight);
  const keyboard = useKeyboardHeight();
  // The undo toast lies over the end of the page: room under it, so the last line can be scrolled clear.
  const toastRoom = useToast((s) => (s.toast && !s.sheets ? TOAST_ROOM : 0));
  const scroller = useRef<ComponentRef<typeof ScrollView>>(null);
  const atEnd = useRef(true);
  const all = Children.toArray(children);
  const header = all.find((x) => isValidElement(x) && (x.type === TopBar || x.type === PageHeader));
  // A SaveBar given as a direct child is pinned to the bottom, above the keyboard and the tab bar.
  const saveBar = all.find((x) => isValidElement<SaveBarProps>(x) && x.type === SaveBar && !x.props.inline);
  const footer = dock ?? saveBar;
  const side = desk ? space.xxl : space.lg;
  const headerTop = insets.top + (desk ? space.lg : 0);
  const pad = {
    paddingTop: header ? headerTop + barH + space.sm : insets.top + (desk ? space.xxl : space.md),
    paddingHorizontal: side,
    // A measured footer sits on the tab bar: room for both, so the last line clears them.
    // With the keyboard open the page doesn't shrink: room for it too, so the last field can rise above it.
    paddingBottom: (footer ? Math.max(168, footerH + tabBar + space.lg) : desk ? space.xxl : 128) + keyboard + (scroll ? toastRoom : 0),
  };
  const column = { width: '100%', maxWidth: spread && wide ? size.wideContent : size.maxContent, alignSelf: 'center' } as const;
  const [page, edge, rim] = [useRef<ComponentRef<typeof View>>(null), useRef<ComponentRef<typeof View>>(null), useRef<ComponentRef<typeof View>>(null)];
  useFlow(!!aside && scroll, scroller, page, edge, rim);
  const inner = <View ref={page} role="main" {...flowPage} style={[column, { gap: space.lg }]}>{all.filter((x) => x !== header && x !== saveBar)}</View>;

  useEffect(keepFieldInView, []);
  // A chat at its end stays there when the field below grows (icons, a photo, a bubble) or the keyboard opens:
  // the room left for them changes, and the newest message must not end up under them.
  useEffect(() => {
    if (stickToEnd && atEnd.current) scroller.current?.scrollToEnd({ animated: false });
  }, [stickToEnd, footerH, keyboard]);
  return (
    <View testID="screen" style={{ flex: 1, backgroundColor: c.bg }}>
      <Backdrop tint={tint} />
      {/* First in the page, so it is read first; it is drawn over the content all the same. */}
      {header ? (
        <View
          testID="screen-header"
          style={[
            s.header,
            { paddingTop: headerTop, paddingHorizontal: side },
            // The page's own colour, fading in under the status bar's (same colour: no seam), never a snap.
            Platform.OS === 'web' ? headerFade(scrolled) : null,
            scrolled && { backgroundColor: `${c.bg}e6`, borderBottomColor: c.line },
          ]}>
          <View onLayout={(e) => setBarH(Math.max(size.bar, Math.round(e.nativeEvent.layout.height)))} style={[column, { minHeight: size.bar, justifyContent: 'center' }]}>
            <Scrolled.Provider value={scrolled}>{header}</Scrolled.Provider>
          </View>
        </View>
      ) : null}
      {scroll ? (
        <ScrollView
          ref={scroller}
          style={{ flex: 1 }}
          contentContainerStyle={pad}
          keyboardShouldPersistTaps="handled"
          scrollEventThrottle={16}
          onContentSizeChange={stickToEnd ? () => atEnd.current && scroller.current?.scrollToEnd({ animated: false }) : undefined}
          onScroll={
            header || stickToEnd
              ? (e) => {
                  const { contentOffset, layoutMeasurement, contentSize } = e.nativeEvent;
                  if (header) setScrolled(contentOffset.y > 4);
                  atEnd.current = contentOffset.y + layoutMeasurement.height >= contentSize.height - 80;
                }
              : undefined
          }>
          {inner}
        </ScrollView>
      ) : (
        <View style={[{ flex: 1 }, pad]}>{inner}</View>
      )}
      {aside ? (
        <View ref={rim} aria-hidden pointerEvents="none" style={[StyleSheet.absoluteFill, { zIndex: 5 }, { color: c.line } as object]} />
      ) : null}
      {aside ? (
        <View ref={edge} pointerEvents="box-none" style={{ position: 'absolute', left: 0, top: headerTop + barH + space.md, zIndex: 6, ...asideEdge }}>
          {aside}
        </View>
      ) : null}
      {footer ? <SaveFooter onHeight={setFooterH}>{footer}</SaveFooter> : null}
    </View>
  );
}

/** What passes the left edge isn't drawn over the sidebar. */
const asideEdge = Platform.OS === 'web' ? ({ clipPath: 'inset(-20px -400px -20px 0)' } as object) : null;

/**
 * Web: the field being typed in stays above the keyboard, the tab bar and a pinned footer: on
 * focus, as the keyboard opens, and as a long text grows. One listener for the whole page (screens
 * kept behind the current one must not scroll too), measuring what covers the bottom where it is.
 */
let watching = false;
function keepFieldInView() {
  if (Platform.OS !== 'web' || typeof document === 'undefined' || watching) return;
  watching = true;
  const scrollParent = (el: HTMLElement) => {
    for (let n = el.parentElement; n; n = n.parentElement) {
      const o = getComputedStyle(n).overflowY;
      if ((o === 'auto' || o === 'scroll') && n.scrollHeight > n.clientHeight) return n;
    }
    return null;
  };
  const fit = () => {
    const el = document.activeElement as HTMLElement | null;
    if (!el || !/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) return;
    const box = el.getBoundingClientRect();
    if (!box.height) return;
    const vv = window.visualViewport;
    let bottom = vv ? vv.offsetTop + vv.height : window.innerHeight;
    // A footer the field isn't in, and the tab bar: whichever starts highest.
    for (const cover of document.querySelectorAll<HTMLElement>('[data-testid="save-footer"], [role="tablist"]')) {
      if (cover.contains(el)) return;
      const top = cover.getBoundingClientRect().top;
      if (top > 0 && top < bottom) bottom = top;
    }
    bottom -= space.md;
    if (box.bottom <= bottom) return;
    const scroller = scrollParent(el);
    // Never past its own top: a tall field shows its start.
    scroller?.scrollBy({ top: Math.min(box.bottom - bottom, box.top - 120) });
  };
  const soon = () => {
    fit();
    // The keyboard slides in over about 300 ms.
    setTimeout(fit, 150);
    setTimeout(fit, 450);
  };
  // Installed once, for as long as the page lives.
  document.addEventListener('focusin', soon);
  document.addEventListener('input', fit);
  window.visualViewport?.addEventListener('resize', soon);
}

/* ---------- Editing: dirty state, save bar, leaving ---------- */

/** True once the form's values differ from where they started (trimmed, "5" = 5). */
export function useDirty(initial: unknown, current: unknown): boolean {
  return isDirty(initial, current);
}

/**
 * Leaving a form: `leave(go)` goes straight when nothing changed, else asks
 * "Abandonner les modifications ?" first. Render `dialog` anywhere in the screen.
 */
export function useLeaveGuard(dirty: boolean) {
  const [pending, setPending] = useState<(() => void) | null>(null);
  const leave = useCallback(
    (go: () => void) => {
      if (dirty) setPending(() => go);
      else go();
    },
    [dirty],
  );
  const dialog = pending ? (
    <DiscardDialog
      onDiscard={() => {
        const go = pending;
        setPending(null);
        go();
      }}
      onKeep={() => setPending(null)}
    />
  ) : null;
  return { leave, dialog };
}

function DiscardDialog({ onDiscard, onKeep }: { onDiscard: () => void; onKeep: () => void }) {
  const c = usePalette();
  return (
    <Modal visible transparent animationType="none" onRequestClose={onKeep} statusBarTranslucent>
      <View testID="discard-dialog" style={[StyleSheet.absoluteFill, { backgroundColor: c.scrim, alignItems: 'center', justifyContent: 'center', padding: space.lg }]}>
        <View accessibilityViewIsModal role="alertdialog" aria-label={tsb.discardTitle} style={{ width: '100%', maxWidth: 380, borderRadius: radius.lg, borderWidth: 1, borderColor: c.line, backgroundColor: c.surface, padding: space.lg, gap: space.lg }}>
          <H2>{tsb.discardTitle}</H2>
          <View style={{ gap: space.sm }}>
            <Button variant="danger" label={tsb.discard} onPress={onDiscard} />
            <Button variant="soft" label={tsb.keepEditing} onPress={onKeep} />
          </View>
        </View>
      </View>
    </Modal>
  );
}

/** Height of the on-screen keyboard: from the visual viewport on the web, from keyboard events on native. */
function useKeyboardHeight() {
  const web = useKeyboardInset();
  const [native, setNative] = useState(0);
  useEffect(() => {
    if (Platform.OS === 'web') return;
    const ios = Platform.OS === 'ios';
    const show = Keyboard.addListener(ios ? 'keyboardWillShow' : 'keyboardDidShow', (e) => setNative(e.endCoordinates.height));
    const hide = Keyboard.addListener(ios ? 'keyboardWillHide' : 'keyboardDidHide', () => setNative(0));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  return Platform.OS === 'web' ? web : native;
}

type SaveBarProps = {
  onSave: () => void;
  /** Greyed and inert: nothing changed yet (edit) or a required field is missing (create). */
  disabled?: boolean;
  label?: string;
  /** Adds the secondary "Annuler". */
  onCancel?: () => void;
  cancelLabel?: string;
  cancelDisabled?: boolean;
  /** In a sheet or a card: a plain row, not pinned to the screen. */
  inline?: boolean;
  icon?: IconName;
  /** Why it is greyed, said above it. */
  why?: string;
};

/** The disabled look: a flat grey button, not a faded accent one. */
function SaveButton({ label, icon, onPress, disabled }: { label: string; icon?: IconName; onPress: () => void; disabled?: boolean }) {
  return (
    <Button
      testID="save-button"
      icon={icon}
      label={label}
      onPress={onPress}
      disabled={disabled}
      accessibilityState={{ disabled: !!disabled }}
      style={{ flex: 1 }}
      {...(disabled ? { 'aria-disabled': true } : null)}
    />
  );
}

/**
 * Always-visible save for an edit screen: greyed until something changed
 * (or, on a create form, until the required fields are valid). As a direct
 * child of <Screen> it is pinned to the bottom; `inline` makes it a plain row,
 * which stays at the bottom of its sheet while the form scrolls behind it.
 */
export function SaveBar({ onSave, disabled, why, label = tsb.save, onCancel, cancelLabel = tsb.cancel, cancelDisabled, inline, icon }: SaveBarProps) {
  const c = usePalette();
  const buttons = (
    <Row style={{ gap: space.sm }}>
      {onCancel ? <Button variant="soft" label={cancelLabel} onPress={onCancel} disabled={cancelDisabled} style={{ flex: 1 }} /> : null}
      <SaveButton label={label} icon={icon} onPress={onSave} disabled={disabled} />
    </Row>
  );
  // A greyed Save says what it is waiting for.
  const row =
    disabled && why ? (
      <View style={{ gap: space.xs }}>
        <Muted testID="save-why" role="status" style={{ fontSize: 13, color: c.ink2 }}>{why}</Muted>
        {buttons}
      </View>
    ) : (
      buttons
    );
  const sheet = useContext(InSheet);
  if (!inline) return row;
  return (
    <View testID="save-bar" style={sheet && Platform.OS === 'web' ? ({ position: 'sticky', bottom: 0, zIndex: 5, paddingVertical: space.sm, backgroundColor: c.surface, borderTopWidth: 1, borderTopColor: c.line } as object) : undefined}>
      {row}
    </View>
  );
}

/** True inside a sheet, where a SaveBar sticks to the bottom. */
export const InSheet = createContext(false);

/** Height of the bottom tab bar that floats over the screens (0 where there is none): AppNav sets it. */
export const TabBarHeight = createContext(0);

/** The quick-add button rises this far above the tab bar: the pinned bar leaves room for it. */
const FAB_RISE = 26;

/** Where a pinned SaveBar sits: above the keyboard, the tab bar (when it shows) and the home indicator. */
function SaveFooter({ children, onHeight }: { children: ReactNode; onHeight?: (h: number) => void }) {
  const c = usePalette();
  const insets = useSafeAreaInsets();
  const desk = useIsDesktop();
  const bar = useContext(TabBarHeight);
  const keyboard = useKeyboardHeight();
  // The keyboard covers the tab bar, so the footer sits right on it.
  const lift = footerLift(keyboard, bar);
  const bottomPad = keyboard > bar
    ? space.sm
    : bar
      ? space.sm + FAB_RISE
      : Platform.OS === 'web'
        ? (`max(env(safe-area-inset-bottom), ${space.md}px)` as unknown as number)
        : Math.max(insets.bottom, space.md);
  return (
    <View
      testID="save-footer"
      onLayout={onHeight ? (e) => onHeight(Math.round(e.nativeEvent.layout.height)) : undefined}
      style={[
        s.footer,
        frost,
        { bottom: lift, paddingBottom: bottomPad, paddingHorizontal: desk ? space.xxl : space.lg, backgroundColor: c.bar, borderTopColor: c.line },
      ]}>
      <View style={{ width: '100%', maxWidth: size.maxContent, alignSelf: 'center' }}>{children}</View>
    </View>
  );
}

/** A raised surface: off-white on paper (ink-blue at night), soft layered shadow, hairline edge. */
export function Card({ style, ...p }: ViewProps) {
  const c = usePalette();
  return <View {...flowCard} style={[s.card, { backgroundColor: c.surface, borderColor: c.line, boxShadow: c.shadowCard }, style]} {...p} />;
}

export function Row({ style, ...p }: ViewProps) {
  return <View style={[{ flexDirection: 'row', alignItems: 'center', gap: space.md }, style]} {...p} />;
}

/* ---------- Controls ---------- */

type BtnProps = PressableProps & {
  label?: string;
  icon?: IconName;
  variant?: 'primary' | 'soft' | 'outline' | 'ghost' | 'danger' | 'warm';
  compact?: boolean;
};

export function Button({ label, icon, variant = 'primary', compact, style, ...p }: BtnProps) {
  const c = usePalette();
  const v = {
    primary: { bg: c.accent, press: c.accentPress, fg: c.onAccent, border: c.accent },
    soft: { bg: c.bgMuted, press: c.line, fg: c.ink, border: c.bgMuted },
    outline: { bg: c.surface, press: c.bgMuted, fg: c.ink, border: c.lineDefault },
    ghost: { bg: 'transparent', press: c.bgMuted, fg: c.ink, border: 'transparent' },
    danger: { bg: c.dangerSoft, press: c.dangerSoft, fg: c.danger, border: c.dangerSoft },
    warm: { bg: c.warmSoft, press: c.warmSoft, fg: c.warm, border: c.warmSoft },
  }[variant];
  // Inert: a flat grey button with muted text, not just a faded accent one.
  if (p.disabled && variant === 'primary') Object.assign(v, { bg: c.bgMuted, press: c.bgMuted, fg: c.muted, border: c.line });
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      style={(st) => [
        s.btn,
        compact && s.btnCompact,
        // Icon-only buttons are round, everywhere.
        !label && s.btnIcon,
        { backgroundColor: st.pressed ? v.press : v.bg, borderColor: v.border },
        variant === 'primary' && !p.disabled && { boxShadow: c.shadowAccent },
        st.pressed && { transform: [{ scale: 0.98 }] },
        typeof style === 'function' ? style(st) : style,
      ]}
      {...p}>
      {icon && <Icon name={icon} size={compact ? 18 : 22} color={v.fg} />}
      {label && <Text style={[s.btnLabel, { color: v.fg }]}>{label}</Text>}
    </Pressable>
  );
}

/** Round 44 px icon button on a surface: header actions, close and back. */
/** A round icon. With `on` it is a switch: tinted when on, and said so to screen readers. */
export function IconButton({ icon, label, onPress, tone = 'surface', on, disabled, testID, caption }: { icon: IconName; label: string; onPress: () => void; tone?: 'surface' | 'ghost'; on?: boolean; disabled?: boolean; testID?: string; /** The name is also written under the icon. */ caption?: boolean }) {
  const c = usePalette();
  const toggle = on !== undefined;
  return (
    <Pressable
      testID={testID}
      accessibilityRole={toggle ? 'switch' : 'button'}
      accessibilityLabel={label}
      accessibilityState={toggle ? { checked: on, disabled } : { disabled }}
      {...(toggle ? { 'aria-checked': on } : null)}
      disabled={disabled}
      onPress={onPress}
      hitSlop={4}
      style={({ pressed }) => [
        s.iconBtn,
        tone === 'surface' && { backgroundColor: c.surface, borderColor: c.line, boxShadow: c.shadowCard },
        on && { backgroundColor: c.accentSoft, borderColor: c.accentText },
        pressed && { backgroundColor: c.bgMuted },
        caption && s.iconCaption,
      ]}>
      <Icon name={icon} size={20} color={on ? c.accentText : c.ink} />
      {caption ? <Text style={[s.caption, { color: on ? c.accentText : c.ink2 }]}>{label}</Text> : null}
    </Pressable>
  );
}

/** Big −/+ stepper with the quantity in mono, the core gesture of remeed. */
/** The quantity still to be said: kept outside the stepper, which is made again when its card changes group. */
let awaited: { name: string; was: string; at: number } | null = null;

export function Stepper({ name, value, unit, onMinus, onPlus, onSet, lastCount, said }: {
  /** For what isn't a stock: its own words for the two buttons and the new value. */ said?: { less: string; more: string; now: string }; /** What is counted: said by each button, so that two steppers never sound alike. */ name: string; value: number | string; unit?: string; onMinus: () => void; onPlus: () => void; /** Tapping the number types it instead. */ onSet?: (n: number) => void; /** The number is the last count, what is left is estimated beside it: said under it. */ lastCount?: boolean; }) {
  const c = usePalette();
  // The text being typed, or null while the number is only shown.
  const [typed, setTyped] = useState<string | null>(null);
  const read = typed === null ? {} : readAmount(typed, RULES.stock);
  const left = `${num(value)}${unit ? ` ${unitFor(value, unit)}` : ''}`;
  // The new number is said after a tap on −1 or +1, not when it changes by itself (sync, another screen).
  const now = said?.now ?? tsv.now(name, left);
  useEffect(() => {
    if (awaited?.name !== name || awaited.was === left) return;
    if (Date.now() - awaited.at < 5000) say(now);
    awaited = null;
  }, [left, name, now]);
  const tap = (step: () => void) => () => {
    awaited = { name, was: left, at: Date.now() };
    step();
  };
  // Escape gives the typing up: nothing is written, not even by the field losing the focus as it goes.
  const givenUp = useRef(false);
  /** Enter says "this is the count", even unchanged; leaving the field only writes another number. */
  const commit = (entered: boolean) => {
    if (typed === null || givenUp.current) return;
    if (read.value !== undefined && (entered || String(read.value) !== String(value).replace(',', '.'))) onSet?.(read.value);
    setTyped(null);
  };
  return (
    <View style={[s.stepper, { backgroundColor: c.bgMuted }]}>
      <Pressable accessibilityRole="button" accessibilityLabel={said?.less ?? tsv.less(name, left)} onPress={tap(onMinus)} hitSlop={6} style={({ pressed }) => [s.stepBtn, { backgroundColor: pressed ? c.line : c.surface }]}>
        <Icon name="remove" size={22} color={c.ink} />
      </Pressable>
      <View style={{ minWidth: 44, alignItems: 'center' }}>
        {typed === null ? (
          <Pressable disabled={!onSet} accessibilityRole={onSet ? 'button' : undefined} accessibilityLabel={onSet ? tes.countButton(String(value), unitFor(value, unit ?? ''), !!lastCount) : undefined} onPress={() => {
            givenUp.current = false;
            setTyped(String(value));
          }} hitSlop={6} style={{ alignItems: 'center', minWidth: 44 }}>
            <Mono style={{ fontSize: 18, fontFamily: font.monoMedium, textDecorationLine: onSet ? 'underline' : 'none', textDecorationColor: c.muted }}>{value}</Mono>
            {unit ? <Mono style={{ fontSize: 13, color: c.muted }}>{unitFor(value, unit)}</Mono> : null}
            {lastCount ? <Mono style={{ fontSize: 13, color: c.muted, textAlign: 'center', maxWidth: 72 }}>{tes.lastCount}</Mono> : null}
          </Pressable>
        ) : (
          <TextInput
            autoFocus
            selectTextOnFocus
            value={typed}
            onChangeText={setTyped}
            onSubmitEditing={() => commit(true)}
            onBlur={() => commit(false)}
            onKeyPress={(e) => {
              if (e.nativeEvent.key !== 'Escape') return;
              e.preventDefault();
              givenUp.current = true;
              setTyped(null);
            }}
            accessibilityLabel={tes.typeCount(unit ?? '')}
            keyboardType="decimal-pad"
            inputMode="decimal"
            enterKeyHint="done"
            style={[{ width: 64, minHeight: 36, padding: 0, textAlign: 'center', fontFamily: font.monoMedium, fontSize: 18, color: read.error ? c.danger : c.ink }, Platform.OS === 'web' && ({ outlineStyle: 'none' } as object)]}
          />
        )}
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel={said?.more ?? tsv.more(name, left)} onPress={tap(onPlus)} hitSlop={6} style={({ pressed }) => [s.stepBtn, { backgroundColor: pressed ? c.line : c.surface }]}>
        <Icon name="add" size={22} color={c.ink} />
      </Pressable>
    </View>
  );
}

export function Ring({ value, level, icon, sizePx = 52 }: { value: number; level: Level; icon: string; sizePx?: number }) {
  const c = usePalette();
  const { fg, bg } = levelColors(c, level);
  const stroke = 4;
  const r = (sizePx - stroke) / 2;
  const circ = 2 * Math.PI * r;
  return (
    <View style={{ width: sizePx, height: sizePx, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={sizePx} height={sizePx} style={StyleSheet.absoluteFill}>
        <Circle cx={sizePx / 2} cy={sizePx / 2} r={r - stroke} fill={bg} opacity={0.6} />
        <Circle cx={sizePx / 2} cy={sizePx / 2} r={r} stroke={c.lineDefault} strokeWidth={stroke} fill="none" />
        <Circle
          cx={sizePx / 2}
          cy={sizePx / 2}
          r={r}
          stroke={fg}
          strokeWidth={stroke}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={`${circ} ${circ}`}
          // What needs acting now is loudest: a whole ring, however little is left.
          strokeDashoffset={level === 'now' ? 0 : circ * (1 - Math.max(0.02, value))}
          transform={`rotate(-90 ${sizePx / 2} ${sizePx / 2})`}
        />
      </Svg>
      <ItemIcon name={icon} size={sizePx * 0.4} />
      {level === 'now' ? (
        <View testID="ring-now" aria-hidden style={{ position: 'absolute', top: -3, right: -3, width: 18, height: 18, borderRadius: 9, backgroundColor: c.surface, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="alert-circle" size={18} color={fg} />
        </View>
      ) : null}
    </View>
  );
}

/** Status pill: a small dot plus the text, so the colour is never the only cue. */
export function Pill({ text, level, icon }: { text: string; level: Level; icon?: IconName }) {
  const c = usePalette();
  const { fg, bg } = levelColors(c, level);
  return (
    <View style={[s.pill, { backgroundColor: bg }]}>
      {/* A shape of its own, for who can't tell the colours apart. */}
      {icon ? <Icon aria-hidden name={icon} size={13} color={fg} /> : <View style={[s.pillDot, { backgroundColor: fg }]} />}
      <Mono style={{ color: fg, fontSize: 13, flexShrink: 1 }}>{text}</Mono>
    </View>
  );
}

/** The glucose range in words, coloured like the value. */
export function RangeBadge({ range }: { range: Range }) {
  return <Pill text={tnav.range[range]} level={rangeLevel(range)} />;
}

export function FieldLabel({ children }: { children: ReactNode }) {
  const c = usePalette();
  return <Mono style={{ fontSize: 13, color: c.muted }}>{children}</Mono>;
}

/** Shared look of every text input, including the browser date/time inputs. */
export function inputLook(c: Palette, focused = false) {
  return {
    color: c.ink,
    borderColor: focused ? c.accent : c.lineDefault,
    backgroundColor: c.surface,
    boxShadow: focused ? `0px 0px 0px 3px ${c.accentSoft}` : undefined,
  };
}

/** A multiline field starts one line high, its text centred, and grows to this many lines. */
const FIELD_LINES = 5;
const LINE = 22;
const PAD = (size.tap - LINE - 2) / 2;

/** react-native-web's textarea doesn't grow by itself (and is two rows high by default). */
function useGrow(on: boolean, value: string | undefined) {
  const ref = useRef<ComponentRef<typeof TextInput>>(null);
  useLayoutEffect(() => {
    const el = ref.current as unknown as HTMLTextAreaElement | null;
    if (!on || Platform.OS !== 'web' || !el) return;
    el.style.height = 'auto';
    // The 2 is the border, which scrollHeight leaves out.
    el.style.height = `${el.scrollHeight + 2}px`;
  }, [on, value]);
  return ref;
}

export function Field({ label, bare, style, onFocus, onBlur, ref, ...p }: TextInputProps & { label: string; ref?: Ref<ComponentRef<typeof TextInput>>; /** No visible label (it still names the field): a chat's message box. */ bare?: boolean }) {
  const c = usePalette();
  const scale = useTextScale();
  const [focused, setFocused] = useState(false);
  // A caller that fixes the height keeps it.
  const grow = !!p.multiline && StyleSheet.flatten(style)?.height === undefined;
  const own = useGrow(grow, p.value);
  useImperativeHandle(ref, () => own.current!);
  // iPhone AutoFill (and some password managers) can fill a field without the input event
  // React listens to: the text shows, the app doesn't see it. Pass it on when the field
  // changes or loses focus.
  const latest = useRef({ value: p.value, onChangeText: p.onChangeText });
  latest.current = { value: p.value, onChangeText: p.onChangeText };
  useEffect(() => {
    const el = own.current as unknown as HTMLInputElement | null;
    if (Platform.OS !== 'web' || !el?.addEventListener) return;
    const sync = () => {
      const { value, onChangeText } = latest.current;
      if (typeof el.value === 'string' && el.value !== (value ?? '')) onChangeText?.(el.value);
    };
    for (const k of ['change', 'blur', 'keyup']) el.addEventListener(k, sync);
    return () => {
      for (const k of ['change', 'blur', 'keyup']) el.removeEventListener(k, sync);
    };
  }, [own]);
  return (
    <View style={{ gap: 6, flex: 1, minWidth: 140 }}>
      {bare ? null : <FieldLabel>{label}</FieldLabel>}
      <TextInput
        ref={own}
        {...(bare && { placeholder: label })}
        // One row, so that an empty textarea is one line high.
        {...(p.multiline && ({ rows: 1 } as object))}
        placeholderTextColor={c.muted}
        // The visible label is a separate text: name the input for screen readers too.
        accessibilityLabel={label}
        onSubmitEditing={p.multiline ? undefined : () => saveNearest(own.current)}
        onFocus={(e) => {
          setFocused(true);
          onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          onBlur?.(e);
        }}
        style={[s.input, p.multiline && [s.multiline, { maxHeight: FIELD_LINES * LINE * scale + 2 * PAD + 2 }], inputLook(c, focused), Platform.OS === 'web' && ({ outlineStyle: 'none' } as object), style]}
        {...p}
      />
    </View>
  );
}

/**
 * Web: Enter in a one-line field presses the save button of the form it is in (its own sheet's, else the
 * screen's). A field with something of its own to do on Enter does that instead.
 */
function saveNearest(from: unknown) {
  // A search only filters what is below it.
  if (Platform.OS !== 'web' || (from as HTMLInputElement | null)?.inputMode === 'search') return;
  for (let n = (from as HTMLElement | null)?.parentElement; n; n = n.parentElement) {
    const save = n.querySelector<HTMLElement>('[data-testid="save-button"]');
    if (save) {
      if (save.getAttribute('aria-disabled') !== 'true') save.click();
      return;
    }
    if (n.matches('[aria-modal="true"], [data-testid="screen"]')) return;
  }
}

/** What a Field holds right now, even text AutoFill put there without telling the app. */
export function fieldText(ref: { current: unknown }, fallback: string): string {
  const v = (ref.current as { value?: unknown } | null)?.value;
  return typeof v === 'string' && v !== '' ? v : fallback;
}

/** Small section label: optional accent number, then the name in spaced capitals. */
export function Eyebrow({ n, children }: { n?: string; children: ReactNode }) {
  const c = usePalette();
  return (
    <Row style={{ gap: space.sm }}>
      {n ? null : <View style={[s.eyebrowDot, { backgroundColor: c.accentText }]} />}
      {/* One text, so it reads as "01 En retard". */}
      <Mono accessibilityRole="header" {...level(2)} style={[s.eyebrow, { color: c.muted }]}>
        {n ? <Text style={{ color: c.accentText }}>{`${n}  `}</Text> : null}
        {children}
      </Mono>
    </Row>
  );
}

/** Nothing here yet. `scene`: the 3D object that goes with the subject, the icon standing in until it is drawn. */
export function Empty({ icon, scene, title, hint, action }: { icon: IconName; scene?: SceneId; title: string; hint?: string; action?: ReactNode }) {
  const c = usePalette();
  const badge = (
    <View style={[s.emptyIcon, { backgroundColor: c.accentSoft }]}>
      <Icon name={icon} size={28} color={c.accentText} />
    </View>
  );
  return (
    <Card style={{ alignItems: 'center', paddingVertical: space.xxl, gap: space.md }}>
      {scene ? <Prop3D scene={scene} size={132} fallback={badge} /> : badge}
      <H2 style={{ textAlign: 'center' }}>{title}</H2>
      {hint ? <Muted style={{ textAlign: 'center' }}>{hint}</Muted> : null}
      {action}
    </Card>
  );
}

/* ---------- Headers ---------- */

/**
 * Top bar of a tab: optional eyebrow (a date, a count), the title, then the
 * screen's own actions, the circle of people and the settings.
 */
export function TopBar({ title, eyebrow, actions }: { title: string; eyebrow?: string; actions?: ReactNode }) {
  const c = usePalette();
  const desk = useIsDesktop();
  const row = useRef<ComponentRef<typeof View>>(null);
  useScreenHeading(title, row);
  return (
    <View ref={row} style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: space.sm, rowGap: space.xs, paddingVertical: space.xs }}>
      <View style={{ flexGrow: 1, flexShrink: 1, maxWidth: '100%' }}>
        {eyebrow ? (
          <Mono style={{ color: c.muted, fontSize: 13, lineHeight: 18 }}>
            {eyebrow}
          </Mono>
        ) : null}
        <Title style={{ fontSize: desk ? 40 : 30, lineHeight: desk ? 46 : 36 }}>
          {title}
        </Title>
      </View>
      <Row style={{ gap: space.xs, flexWrap: 'wrap', marginLeft: 'auto', justifyContent: 'flex-end', flexShrink: 1, maxWidth: '100%' }}>
        {actions}
        <IconButton caption icon="people-outline" label={tnav.circle} onPress={() => router.push('/circle' as Href)} />
        <IconButton caption icon="settings-outline" label={tnav.settings} onPress={() => router.push('/settings' as Href)} />
      </Row>
    </View>
  );
}

/**
 * Header of a modal or pushed screen: back (‹) for pushed screens, close (×)
 * for modals, the title, and an optional action on the right. A name someone
 * wrote (a goal, a list) can take two lines, after its `mark`. `scrollTitle` is
 * for screens whose content already starts with the title: it shows in the bar
 * only once that has scrolled away.
 */
export function PageHeader({ title, name, mark, scrollTitle, onClose, back, right, guarded }: { title?: string; /** The page's name in the tab's title, when the bar shows none. */ name?: string; mark?: ReactNode; scrollTitle?: ReactNode; onClose: () => void; back?: boolean; right?: ReactNode; /** `onClose` asks before it drops what was typed. */ guarded?: boolean }) {
  const c = usePalette();
  const scrolled = useContext(Scrolled);
  // Opened over Today: closed, not gone back from.
  const inDrop = useContext(InDrop);
  if (inDrop) back = false;
  const row = useRef<ComponentRef<typeof View>>(null);
  useScreenHeading(title ?? name, row);
  useEscape(onClose, row, true, guarded);
  const text = title ?? (scrolled ? scrollTitle : undefined);
  const long = (title?.length ?? 0) > 22;
  return (
    <View ref={row} style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: space.md }}>
      <IconButton icon={back ? 'chevron-back' : 'close'} label={back ? tnav.back : tnav.close} onPress={onClose} />
      <View style={{ flex: 1, minWidth: 120, flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
        {mark}
        {text ? (
          <Text accessibilityRole={title ? 'header' : undefined} {...level(1)} aria-hidden={title ? undefined : true} style={[s.h2, { flex: 1, color: c.ink, fontSize: long ? 18 : 20, lineHeight: long ? 22 : 26 }]}>
            {text}
          </Text>
        ) : null}
      </View>
      {right}
    </View>
  );
}

const s = StyleSheet.create({
  footer: { position: 'absolute', left: 0, right: 0, zIndex: 10, paddingTop: space.sm, borderTopWidth: 1 },
  header: { position: 'absolute', top: 0, left: 0, right: 0, zIndex: 10, borderBottomWidth: 1, borderBottomColor: 'transparent' },
  title: { fontFamily: font.displayHeavy, letterSpacing: -1.2 },
  h2: { fontFamily: font.display, fontSize: 22, letterSpacing: -0.6 },
  body: { fontFamily: font.text, fontSize: 16, lineHeight: 22 },
  mono: { fontFamily: font.mono, fontSize: 14 },
  display: { fontFamily: font.monoMedium, fontSize: 22, letterSpacing: -0.5 },
  displayBig: { fontFamily: font.monoMedium, fontSize: 68, lineHeight: 74, letterSpacing: -3 },
  card: { borderWidth: 1, borderRadius: radius.lg, padding: space.lg },
  btn: {
    maxWidth: '100%',
    minHeight: size.tap,
    paddingHorizontal: space.xl,
    borderRadius: radius.md,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
  },
  btnCompact: { minHeight: size.tap, paddingHorizontal: space.md },
  btnIcon: { paddingHorizontal: 0, width: size.tap, borderRadius: radius.pill },
  btnLabel: { fontFamily: font.textMedium, fontSize: 16, flexShrink: 1, textAlign: 'center' },
  iconCaption: { width: 'auto', height: 'auto', minWidth: size.icon, minHeight: size.tap, borderRadius: radius.md, paddingHorizontal: 6, paddingVertical: 4, gap: 2 },
  caption: { fontFamily: font.textMedium, fontSize: 13, lineHeight: 16 },
  iconBtn: {
    width: size.icon,
    height: size.icon,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepper: { flexDirection: 'row', alignItems: 'center', borderRadius: radius.pill, padding: 4, gap: 2 },
  stepBtn: { width: 44, height: 44, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.pill, alignSelf: 'flex-start', maxWidth: '100%', flexShrink: 1 },
  pillDot: { width: 6, height: 6, borderRadius: 3 },
  input: { borderWidth: 1, borderRadius: radius.md, minHeight: size.tap, paddingHorizontal: space.md, fontFamily: font.text, fontSize: 16 },
  multiline: { lineHeight: LINE, paddingTop: PAD, paddingBottom: PAD, textAlignVertical: 'center' },
  eyebrow: { fontSize: 13, letterSpacing: 0.4 },
  eyebrowDot: { width: 5, height: 5, borderRadius: 3 },
  emptyIcon: { width: 56, height: 56, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
});
