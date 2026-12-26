import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Line, Polyline, Rect, Text as SvgText } from 'react-native-svg';
import { Icon, Mono, Muted, pressedState, Row, usePalette, type IconName } from '@/components/ui';
import { font, radius, space, type Palette } from '@/constants/theme';
import { classify, type Entry, formatGlucose, type Range, type Settings, type Trend } from '@/lib/diabetes';
import { dateLocale, num, t, tpump, HM } from '@/lib/i18n';
import { clearTicks } from '@/lib/chartTicks';
import { useTextScale } from '@/lib/textScale';
import { useBasalWords } from '@/lib/usePump';

export const TREND_ARROW: Record<Trend, string> = { upFast: '↑↑', up: '↗', flat: '→', down: '↘', downFast: '↓↓' };

export function rangeColor(p: Palette, range: Range) {
  if (range === 'in') return p.success;
  if (range === 'high') return p.warn;
  return p.danger;
}

export const clock = (at: string) => new Date(at).toLocaleTimeString(dateLocale, HM);

export function useNow(everyMs = 30_000) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    setNow(new Date());
    const id = setInterval(() => setNow(new Date()), everyMs);
    return () => clearInterval(id);
  }, [everyMs]);
  return now;
}

export function Chip({ label, on, onPress, accessibilityLabel, dot }: { label: string; on?: boolean; onPress: () => void; accessibilityLabel?: string; /** The colour it stands for. */ dot?: string }) {
  const c = usePalette();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      {...pressedState(!!on)}
      onPress={onPress}
      style={({ pressed }) => [
        st.chip,
        { borderColor: on ? c.accent : c.lineDefault, backgroundColor: on ? c.accent : pressed ? c.bgMuted : c.surface },
        on && { boxShadow: c.shadowAccent },
      ]}>
      {on ? <Icon name="checkmark" size={16} color={c.onAccent} /> : dot ? <View aria-hidden style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: dot }} /> : null}
      <Text style={{ flexShrink: 1, fontFamily: font.textMedium, fontSize: 14, color: on ? c.onAccent : c.ink }}>{label}</Text>
    </Pressable>
  );
}

export function EntryRow({ entry, settings }: { entry: Entry; settings: Settings }) {
  const c = usePalette();
  const words = useBasalWords();
  let icon: IconName = 'water';
  let color = c.ink;
  let value: string;
  let label: string = t.glucose;
  if (entry.kind === 'glucose') {
    color = rangeColor(c, classify(entry.value, settings));
    value = `${num(formatGlucose(entry.value, settings.unit))} ${settings.unit}`;
  } else if (entry.kind === 'carbs') {
    icon = 'restaurant';
    label = t.carbs;
    value = `${num(entry.value)} g`;
  } else {
    icon = 'eyedrop';
    const basal = entry.insulin === 'basal';
    label = (basal ? settings.basalName : settings.rapidName) || `${t.insulin} · ${basal ? words.basal : t.rapid}`;
    value = `${num(entry.value)} U`;
  }
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => router.push({ pathname: '/log', params: { id: entry.id } })}
      style={({ pressed }) => [st.row, { borderTopColor: c.line }, pressed && { backgroundColor: c.bgMuted }]}>
      <Mono style={{ width: 46, color: c.muted }}>{clock(entry.at)}</Mono>
      <Ionicons name={icon} size={18} color={entry.kind === 'glucose' ? color : c.muted} />
      <View style={{ flex: 1 }}>
        <Text numberOfLines={1} style={{ fontFamily: font.text, fontSize: 15, color: c.ink }}>{label}</Text>
        {entry.source || entry.tag || entry.note ? (
          <Muted numberOfLines={1} style={{ fontSize: 13, lineHeight: 16 }}>
            {[entry.source && tpump.pump, entry.tag && t.tags[entry.tag], entry.note].filter(Boolean).join(' · ')}
          </Muted>
        ) : null}
      </View>
      <Mono style={{ color, fontFamily: font.monoMedium, fontSize: 15 }}>{value}</Mono>
    </Pressable>
  );
}

const HOUR = 3600_000;
const FULL_H = 150;

/** Last 24 h of readings over the target band. `bare`: the curve alone, small, for a tile. */
export function GlucoseChart({ entries, settings, now, bare }: { entries: Entry[]; settings: Settings; now: Date; bare?: number }) {
  const H = bare ?? FULL_H;
  const PAD = bare ? 0 : 30;
  const c = usePalette();
  const [w, setW] = useState(0);
  const textScale = useTextScale();
  const end = now.getTime();
  const start = end - 24 * HOUR;
  const points = entries
    .filter((e) => e.kind === 'glucose' && Date.parse(e.at) >= start && Date.parse(e.at) <= end + 60_000)
    .sort((a, b) => a.at.localeCompare(b.at));
  // Small, it keeps close to the target band, or the curve would be flat.
  const top = Math.max(bare ? settings.high + 15 : 300, ...points.map((p) => p.value + (bare ? 8 : 20)));
  const bottom = Math.min(bare ? settings.low - 15 : 40, ...points.map((p) => p.value - (bare ? 8 : 10)));
  const plot = bare ? H - 6 : H - 18;
  const x = (ms: number) => PAD + ((ms - start) / (24 * HOUR)) * (w - PAD - 6);
  const y = (v: number) => 6 + (1 - (v - bottom) / (top - bottom)) * (plot - 6);
  // Fewer times are written when they would touch: a mono letter of this size is 6 px wide, more with large text.
  const ticks = bare
    ? []
    : clearTicks(
        [20, 14, 8, 0].map((h) => {
          const label = h ? clock(new Date(end - h * HOUR).toISOString()) : t.nowChip;
          return { h, label, x: x(end - h * HOUR), width: label.length * 6 * textScale, anchor: h ? ('middle' as const) : ('end' as const) };
        }),
      );

  return (
    <Row style={{ alignSelf: 'stretch' }}>
      <View style={{ flex: 1, height: H }} onLayout={(e) => setW(e.nativeEvent.layout.width)}>
        {w > 0 && (
          <Svg width={w} height={H}>
            <Rect x={PAD} y={y(settings.high)} width={w - PAD} height={y(settings.low) - y(settings.high)} fill={c.successSoft} />
            {!bare && [settings.low, settings.high].map((v) => (
              <SvgText key={v} x={0} y={y(v) + 4} fontSize={10} fontFamily={font.mono} fill={c.muted}>
                {num(formatGlucose(v, settings.unit))}
              </SvgText>
            ))}
            {ticks.map((k) => (
              <SvgText key={k.h} testID="chart-time" x={k.x} y={H - 3} fontSize={10} fontFamily={font.mono} fill={c.muted} textAnchor={k.anchor}>
                {k.label}
              </SvgText>
            ))}
            {bare ? null : <Line x1={PAD} x2={w} y1={plot} y2={plot} stroke={c.line} />}
            {points.length > 1 && (
              <Polyline
                points={points.map((p) => `${x(Date.parse(p.at))},${y(p.value)}`).join(' ')}
                fill="none"
                stroke={c.lineStrong}
                strokeWidth={1.5}
              />
            )}
            {points.map((p) => (
              <Circle key={p.id} cx={x(Date.parse(p.at))} cy={y(p.value)} r={(p.id.startsWith('cl-') ? 2 : 4) * (bare ? 0.6 : 1)} fill={rangeColor(c, classify(p.value, settings))} />
            ))}
          </Svg>
        )}
      </View>
    </Row>
  );
}

const st = StyleSheet.create({
  // A long label (a person's name) wraps inside the chip on a narrow or zoomed screen, never past its edge.
  chip: { minHeight: 44, maxWidth: '100%', paddingHorizontal: space.lg, borderRadius: radius.pill, borderWidth: 1, flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 48, borderTopWidth: 1, paddingVertical: space.xs },
});
