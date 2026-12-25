import { useState } from 'react';
import { Platform, View } from 'react-native';
import Svg, { Line, Path, Rect, Text as SvgText } from 'react-native-svg';
import { Mono, Muted, usePalette } from '@/components/ui';
import { font, space } from '@/constants/theme';
import { type Bin, BIN_MIN, level, REF, runs } from '@/lib/agp';
import { tagp } from '@/lib/agpText';
import { formatGlucose, type Unit } from '@/lib/diabetes';
import { isFr, num } from '@/lib/i18n';

const H = 200;
const LEFT = 34;
const RIGHT = 10;
const TOP = 8;
const BOTTOM = 22;

const hour = (m: number) => `${Math.floor(m / 60)}${isFr ? ' h' : ':'}${m % 60 ? String(m % 60).padStart(2, '0') : isFr ? '' : '00'}`;

/** A typical day: the middle value at each hour, between its two bands. Touch or hover to read an hour. */
export function AgpChart({ curve, unit }: { curve: Bin[]; unit: Unit }) {
  const c = usePalette();
  const [w, setW] = useState(0);
  const [at, setAt] = useState<number | null>(null);
  const x = (m: number) => LEFT + (m / 1440) * (w - LEFT - RIGHT);
  const y = (v: number) => TOP + (1 - level(v)) * (H - TOP - BOTTOM);
  const g = (v: number) => num(formatGlucose(v, unit));
  const bins = curve.filter((b) => b !== null);
  const stretches = runs(curve);
  const path = (list: [number, number][]) => list.map(([px, py], i) => `${i ? 'L' : 'M'}${px} ${py}`).join(' ');
  const band = (hi: 'p95' | 'p75', lo: 'p5' | 'p25') =>
    stretches.map((r) => `${path([...r.map((b): [number, number] => [x(b.m), y(b[hi])]), ...[...r].reverse().map((b): [number, number] => [x(b.m), y(b[lo])])])} Z`).join(' ');
  const picked = at === null ? null : curve[at];
  const pick = (px: number) => w > 0 && setAt(Math.max(0, Math.min(curve.length - 1, Math.round((((px - LEFT) / (w - LEFT - RIGHT)) * 1440) / BIN_MIN))));
  const left = (e: { currentTarget: unknown; clientX: number }) => e.clientX - (e.currentTarget as HTMLElement).getBoundingClientRect().left;
  const mid = bins.map((b) => b.p50);

  return (
    <View style={{ gap: space.xs }}>
      <View style={{ minHeight: 20 }}>{picked ? <Mono style={{ color: c.ink, fontSize: 13 }}>{`${hour(picked.m)} · ${g(picked.p50)} (${g(picked.p25)} – ${g(picked.p75)})`}</Mono> : <Muted style={{ fontSize: 13 }}>{unit}</Muted>}</View>
      <View
        testID="agp-chart"
        role="img"
        aria-label={`${tagp.curve}. ${g(Math.min(...mid))} – ${g(Math.max(...mid))} ${unit}`}
        style={[{ height: H }, Platform.OS === 'web' && ({ touchAction: 'pan-y pinch-zoom', cursor: 'crosshair' } as object)]}
        onLayout={(e) => setW(e.nativeEvent.layout.width)}
        {...(Platform.OS === 'web'
          ? ({
              onPointerDown: (e: PointerEvent) => pick(left(e as never)),
              onPointerMove: (e: PointerEvent) => pick(left(e as never)),
              onPointerLeave: () => setAt(null),
            } as object)
          : { onStartShouldSetResponder: () => true, onResponderMove: (e: { nativeEvent: { locationX: number } }) => pick(e.nativeEvent.locationX), onResponderRelease: () => setAt(null) })}>
        {w > 0 ? (
          <Svg width={w} height={H}>
            <Rect x={LEFT} y={y(REF.high)} width={w - LEFT - RIGHT} height={y(REF.low) - y(REF.high)} fill={c.success} opacity={0.1} />
            <Path d={band('p95', 'p5')} fill={c.accent} opacity={0.16} />
            <Path d={band('p75', 'p25')} fill={c.accent} opacity={0.3} />
            {[REF.low, REF.high].map((v) => (
              <Line key={v} x1={LEFT} x2={w - RIGHT} y1={y(v)} y2={y(v)} stroke={c.success} strokeWidth={1} />
            ))}
            {[REF.low, REF.high, REF.veryHigh].map((v) => (
              <SvgText key={v} x={LEFT - 6} y={y(v) + 4} fontSize={11} fontFamily={font.mono} fill={c.muted} textAnchor="end">
                {g(v)}
              </SvgText>
            ))}
            <Path d={stretches.map((r) => path(r.map((b) => [x(b.m), y(b.p50)]))).join(' ')} stroke={c.accent} strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" fill="none" />
            {picked ? <Line x1={x(picked.m)} x2={x(picked.m)} y1={TOP} y2={H - BOTTOM} stroke={c.ink} strokeWidth={1} /> : null}
            {[0, 6, 12, 18, 24].map((h) => (
              <SvgText key={h} x={x(h * 60)} y={H - 6} fontSize={11} fontFamily={font.mono} fill={c.muted} textAnchor={h === 0 ? 'start' : h === 24 ? 'end' : 'middle'}>
                {hour(h * 60)}
              </SvgText>
            ))}
          </Svg>
        ) : null}
      </View>
    </View>
  );
}
