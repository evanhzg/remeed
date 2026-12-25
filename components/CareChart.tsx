import { useState } from 'react';
import { Platform, View } from 'react-native';
import Svg, { Circle, Line, Path, Rect, Text as SvgText } from 'react-native-svg';
import { MoodFace } from '@/components/MoodFace';
import { Card, Display, H2, Mono, Muted, Row, usePalette } from '@/components/ui';
import { font, space } from '@/constants/theme';
import { type Check, type Custom, defOf, keysOf, lastDays, series } from '@/lib/care';
import { averageOf, dayLabel, formatNumber } from '@/lib/careFormat';
import { measureName, tca } from '@/lib/careText';
import { num } from '@/lib/i18n';

const H = 112;
const LEFT = 34;
const RIGHT = 8;
const TOP = 10;
const BOTTOM = 20;

/**
 * One measure, one value a day. A day without a check-in leaves a gap: nothing is drawn in between.
 * Blood pressure is a bar from the low number to the high one. Touch or hover a day to read it.
 */
export function CareChart({ id, custom, checks, days: n, now }: { id: string; custom: Custom[]; checks: Check[]; days: number; now: number }) {
  const c = usePalette();
  const [w, setW] = useState(0);
  const [at, setAt] = useState<number | null>(null);
  const def = defOf(id, custom);
  const avg = averageOf(id, checks, n, now, custom);
  if (!def) return null;
  const name = measureName(id, custom);
  const days = lastDays(n, now);
  const [main, low] = keysOf(id).map((k) => series(checks, k, days));
  const known = [...main, ...(low ?? [])].flatMap((p) => (p.value === null ? [] : [p.value]));

  const fixed = def.kind === 'faces' || def.kind === 'level';
  const lo = Math.min(...known);
  const hi = Math.max(...known);
  // A flat line keeps some room around it, so that a tiny change doesn't look like a cliff.
  const room = Math.max((hi - lo) * 0.15, Math.abs(hi) * 0.03, def.step * 2);
  const [y0, y1] = fixed ? [def.min, def.max] : [Math.max(def.min, Math.floor(lo - room)), Math.ceil(hi + room)];
  const x = (i: number) => LEFT + ((i + 0.5) / n) * (w - LEFT - RIGHT);
  const y = (v: number) => TOP + (1 - (v - y0) / (y1 - y0 || 1)) * (H - TOP - BOTTOM);
  const r = n > 14 ? 3 : 4;

  let line = '';
  main.forEach((p, i) => {
    if (p.value !== null) line += `${i > 0 && main[i - 1].value !== null ? 'L' : 'M'}${x(i)} ${y(p.value)} `;
  });

  const read = (i: number) => {
    const p = main[i];
    if (p.value === null) return tca.nothingOn;
    if (low) return `${Math.round(p.value)}/${low[i].value === null ? '–' : Math.round(low[i].value!)} mmHg`;
    return id === 'mood' ? `${tca.moods[Math.round(p.value) - 1]}` : formatNumber(id, p.value, custom);
  };
  const pick = (px: number) => w > 0 && setAt(Math.max(0, Math.min(n - 1, Math.floor(((px - LEFT) / (w - LEFT - RIGHT)) * n))));
  const left = (e: { currentTarget: unknown; clientX: number }) => e.clientX - (e.currentTarget as HTMLElement).getBoundingClientRect().left;

  return (
    <Card testID={`chart-${id}`} style={{ gap: space.sm }}>
      <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <H2 style={{ fontSize: 17, flex: 1 }}>{name}</H2>
        {at !== null && avg ? (
          <View style={{ alignItems: 'flex-end' }}>
            <Mono style={{ color: c.ink }}>{read(at)}</Mono>
            <Muted style={{ fontSize: 13 }}>{dayLabel(days[at])}</Muted>
          </View>
        ) : avg ? (
          <View style={{ alignItems: 'flex-end' }}>
            <Display style={{ fontSize: 18, lineHeight: 24 }}>{avg.text}</Display>
            <Muted style={{ fontSize: 13 }}>{tca.average.toLowerCase()}</Muted>
          </View>
        ) : null}
      </Row>
      {!avg ? (
        <Muted>{tca.noneYet}</Muted>
      ) : (
        <>
          <View
            role="img"
            aria-label={`${tca.perDay(name)}. ${tca.average} ${avg.text}, ${avg.range}, ${tca.noted(avg.days)}`}
            style={[{ height: H }, Platform.OS === 'web' && ({ touchAction: 'pan-y pinch-zoom', cursor: 'crosshair' } as object)]}
            onLayout={(e) => setW(e.nativeEvent.layout.width)}
            {...(Platform.OS === 'web'
              ? ({
                  onPointerDown: (e: PointerEvent) => pick(left(e as never)),
                  onPointerMove: (e: PointerEvent) => pick(left(e as never)),
                  onPointerLeave: () => setAt(null),
                } as object)
              : { onStartShouldSetResponder: () => true, onResponderMove: (e: { nativeEvent: { locationX: number } }) => pick(e.nativeEvent.locationX), onResponderRelease: () => setAt(null) })}>
            {w > 0 && (
              <View aria-hidden pointerEvents="none">
                <Svg width={w} height={H}>
                  {[y0, y1].map((v) => (
                    <Line key={v} x1={LEFT} x2={w - RIGHT} y1={y(v)} y2={y(v)} stroke={c.line} />
                  ))}
                  {id === 'mood'
                    ? null
                    : [y0, y1].map((v) => (
                        <SvgText key={v} x={0} y={y(v) + 4} fontSize={11} fontFamily={font.mono} fill={c.muted}>
                          {num(v)}
                        </SvgText>
                      ))}
                  {[0, n - 1].map((i) => (
                    <SvgText key={i} x={i ? w - RIGHT : LEFT} y={H - 4} fontSize={11} fontFamily={font.mono} fill={c.muted} textAnchor={i ? 'end' : 'start'}>
                      {i ? tca.doneToday : dayLabel(days[0])}
                    </SvgText>
                  ))}
                  {at !== null && <Line x1={x(at)} x2={x(at)} y1={TOP - 6} y2={H - BOTTOM} stroke={c.lineStrong} strokeWidth={1} />}
                  {low
                    ? main.map((p, i) =>
                        p.value !== null && low[i].value !== null ? (
                          <Rect key={i} x={x(i) - r} width={r * 2} y={y(p.value)} height={Math.max(2, y(low[i].value!) - y(p.value))} rx={r} fill={c.accentText} />
                        ) : null,
                      )
                    : [
                        <Path key="line" d={line} stroke={c.accentText} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" fill="none" />,
                        ...main.map((p, i) => (p.value === null ? null : <Circle key={i} cx={x(i)} cy={y(p.value)} r={at === i ? r + 1.5 : r} fill={c.accentText} stroke={c.surface} strokeWidth={n > 14 ? 1 : 2} />)),
                      ]}
                </Svg>
                {id === 'mood'
                  ? [1, 5].map((v) => (
                      <View key={v} style={{ position: 'absolute', left: 0, top: y(v) - 11 }}>
                        <MoodFace level={v} size={22} />
                      </View>
                    ))
                  : null}
              </View>
            )}
          </View>
          <Muted style={{ fontSize: 13 }}>{[tca.noted(avg.days), avg.change].filter(Boolean).join(' · ')}</Muted>
        </>
      )}
    </Card>
  );
}
