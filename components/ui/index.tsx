import Ionicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps, ReactNode } from 'react';
import {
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
import Svg, { Circle } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useColorScheme } from '@/components/useColorScheme';
import { DESKTOP_BREAKPOINT, dark, font, light, radius, size, space, type Palette } from '@/constants/theme';
import type { Level } from '@/lib/predict';

export type IconName = ComponentProps<typeof Ionicons>['name'];

export function usePalette(): Palette {
  return useColorScheme() === 'dark' ? dark : light;
}

export function useIsDesktop() {
  return useWindowDimensions().width >= DESKTOP_BREAKPOINT;
}

export function levelColors(p: Palette, level: Level) {
  if (level === 'now') return { fg: p.danger, bg: p.dangerSoft };
  if (level === 'soon') return { fg: p.warn, bg: p.warnSoft };
  return { fg: p.success, bg: p.successSoft };
}

/* ---------- Text ---------- */

type TxtProps = TextProps & { color?: string };

export function Title({ style, color, ...p }: TxtProps) {
  const c = usePalette();
  const desk = useIsDesktop();
  return (
    <Text
      accessibilityRole="header"
      style={[s.title, { color: color ?? c.ink, fontSize: desk ? 44 : 34, lineHeight: desk ? 48 : 38 }, style]}
      {...p}
    />
  );
}

export function H2({ style, color, ...p }: TxtProps) {
  const c = usePalette();
  return <Text style={[s.h2, { color: color ?? c.ink }, style]} {...p} />;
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

/** Word highlighted like monid's hero: accent block behind white text. */
export function Mark({ children }: { children: ReactNode }) {
  const c = usePalette();
  return <Text style={{ backgroundColor: c.accent, color: c.onAccent }}> {children} </Text>;
}

/* ---------- Layout ---------- */

export function Screen({ children, scroll = true }: { children: ReactNode; scroll?: boolean }) {
  const c = usePalette();
  const insets = useSafeAreaInsets();
  const desk = useIsDesktop();
  const pad = {
    paddingTop: insets.top + (desk ? space.xxl : space.lg),
    paddingHorizontal: desk ? space.xxl : space.lg,
    paddingBottom: desk ? space.xxl : 120,
  };
  const inner = <View style={{ width: '100%', maxWidth: size.maxContent, alignSelf: 'center', gap: space.lg }}>{children}</View>;
  if (!scroll) return <View style={[{ flex: 1, backgroundColor: c.bg }, pad]}>{inner}</View>;
  return (
    <ScrollView style={{ flex: 1, backgroundColor: c.bg }} contentContainerStyle={pad} keyboardShouldPersistTaps="handled">
      {inner}
    </ScrollView>
  );
}

export function Card({ style, ...p }: ViewProps) {
  const c = usePalette();
  return <View style={[s.card, { backgroundColor: c.bg, borderColor: c.line }, style]} {...p} />;
}

export function Row({ style, ...p }: ViewProps) {
  return <View style={[{ flexDirection: 'row', alignItems: 'center', gap: space.md }, style]} {...p} />;
}

/* ---------- Controls ---------- */

type BtnProps = PressableProps & {
  label?: string;
  icon?: IconName;
  variant?: 'primary' | 'soft' | 'outline' | 'ghost' | 'danger';
  compact?: boolean;
};

export function Button({ label, icon, variant = 'primary', compact, style, ...p }: BtnProps) {
  const c = usePalette();
  const v = {
    primary: { bg: c.accent, press: c.accentPress, fg: c.onAccent, border: c.accent },
    soft: { bg: c.bgMuted, press: c.line, fg: c.ink, border: c.bgMuted },
    outline: { bg: c.bg, press: c.bgMuted, fg: c.ink, border: c.lineDefault },
    ghost: { bg: 'transparent', press: c.bgMuted, fg: c.ink, border: 'transparent' },
    danger: { bg: c.dangerSoft, press: c.dangerSoft, fg: c.danger, border: c.dangerSoft },
  }[variant];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      style={(st) => [
        s.btn,
        compact && s.btnCompact,
        !label && s.btnIcon,
        variant === 'outline' && { borderRadius: radius.pill },
        { backgroundColor: st.pressed ? v.press : v.bg, borderColor: v.border },
        typeof style === 'function' ? style(st) : style,
      ]}
      {...p}>
      {icon && <Ionicons name={icon} size={compact ? 18 : 22} color={v.fg} />}
      {label && <Text style={[s.btnLabel, { color: v.fg }]}>{label}</Text>}
    </Pressable>
  );
}

/** Big −/+ stepper with the quantity in mono, the core gesture of remeed. */
export function Stepper({ value, unit, onMinus, onPlus }: { value: number | string; unit?: string; onMinus: () => void; onPlus: () => void }) {
  const c = usePalette();
  return (
    <View style={[s.stepper, { backgroundColor: c.bgMuted }]}>
      <Pressable accessibilityRole="button" accessibilityLabel="−1" onPress={onMinus} hitSlop={6} style={({ pressed }) => [s.stepBtn, pressed && { backgroundColor: c.line }]}>
        <Ionicons name="remove" size={22} color={c.ink} />
      </Pressable>
      <View style={{ minWidth: 44, alignItems: 'center' }}>
        <Mono style={{ fontSize: 18, fontFamily: font.monoMedium }}>{value}</Mono>
        {unit ? <Mono style={{ fontSize: 10, color: c.muted }}>{unit}</Mono> : null}
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel="+1" onPress={onPlus} hitSlop={6} style={({ pressed }) => [s.stepBtn, pressed && { backgroundColor: c.line }]}>
        <Ionicons name="add" size={22} color={c.ink} />
      </Pressable>
    </View>
  );
}

export function Ring({ value, level, icon, sizePx = 52 }: { value: number; level: Level; icon: IconName; sizePx?: number }) {
  const c = usePalette();
  const { fg, bg } = levelColors(c, level);
  const stroke = 4;
  const r = (sizePx - stroke) / 2;
  const circ = 2 * Math.PI * r;
  return (
    <View style={{ width: sizePx, height: sizePx, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={sizePx} height={sizePx} style={StyleSheet.absoluteFill}>
        <Circle cx={sizePx / 2} cy={sizePx / 2} r={r} stroke={bg} strokeWidth={stroke} fill="none" />
        <Circle
          cx={sizePx / 2}
          cy={sizePx / 2}
          r={r}
          stroke={fg}
          strokeWidth={stroke}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={`${circ} ${circ}`}
          strokeDashoffset={circ * (1 - Math.max(0.02, value))}
          transform={`rotate(-90 ${sizePx / 2} ${sizePx / 2})`}
        />
      </Svg>
      <Ionicons name={icon} size={sizePx * 0.4} color={c.ink} />
    </View>
  );
}

export function Pill({ text, level }: { text: string; level: Level }) {
  const c = usePalette();
  const { fg, bg } = levelColors(c, level);
  return (
    <View style={[s.pill, { backgroundColor: bg }]}>
      <Mono style={{ color: fg, fontSize: 12 }}>{text}</Mono>
    </View>
  );
}

export function Field({ label, style, ...p }: TextInputProps & { label: string }) {
  const c = usePalette();
  return (
    <View style={{ gap: 6, flex: 1, minWidth: 140 }}>
      <Mono style={{ fontSize: 11, color: c.muted, textTransform: 'uppercase', letterSpacing: 1 }}>{label}</Mono>
      <TextInput
        placeholderTextColor={c.muted}
        // The visible label is a separate text: name the input for screen readers too.
        accessibilityLabel={label}
        style={[s.input, { color: c.ink, borderColor: c.lineDefault, backgroundColor: c.bg }, style]}
        {...p}
      />
    </View>
  );
}

export function Eyebrow({ n, children }: { n?: string; children: ReactNode }) {
  const c = usePalette();
  return (
    <Mono style={{ fontSize: 12, color: c.muted, letterSpacing: 2, textTransform: 'uppercase' }}>
      {n ? `${n}  ` : ''}
      {children}
    </Mono>
  );
}

export function Empty({ icon, title, hint, action }: { icon: IconName; title: string; hint?: string; action?: ReactNode }) {
  const c = usePalette();
  return (
    <Card style={{ alignItems: 'center', paddingVertical: space.xxl, gap: space.md }}>
      <Ionicons name={icon} size={36} color={c.accent} />
      <H2 style={{ textAlign: 'center' }}>{title}</H2>
      {hint ? <Muted style={{ textAlign: 'center' }}>{hint}</Muted> : null}
      {action}
    </Card>
  );
}

const s = StyleSheet.create({
  title: { fontFamily: font.displayHeavy, letterSpacing: -1.5 },
  h2: { fontFamily: font.display, fontSize: 22, letterSpacing: -0.6 },
  body: { fontFamily: font.text, fontSize: 16, lineHeight: 22 },
  mono: { fontFamily: font.mono, fontSize: 14 },
  card: { borderWidth: 1, borderRadius: radius.lg, padding: space.lg },
  btn: {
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
  btnIcon: { paddingHorizontal: 0, width: size.tap },
  btnLabel: { fontFamily: font.textMedium, fontSize: 16 },
  stepper: { flexDirection: 'row', alignItems: 'center', borderRadius: radius.pill, padding: 4 },
  stepBtn: { width: 44, height: 44, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  pill: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.pill, alignSelf: 'flex-start' },
  input: { borderWidth: 1, borderRadius: radius.md, minHeight: size.tap, paddingHorizontal: space.md, fontFamily: font.text, fontSize: 16 },
});
