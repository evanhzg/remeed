import { createElement } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import Svg, { Circle, Defs, Path, Pattern, RadialGradient, Rect, Stop } from 'react-native-svg';
import { useColorScheme } from '@/components/useColorScheme';
import { paletteOf, seasonDrawn } from '@/constants/theme';
import { rgba } from '@/lib/accent';
import { useLook, usePaint } from '@/lib/designStore';
import type { Range } from '@/lib/diabetes';
import type { Season } from '@/lib/look';
import { TINT_ALPHA } from '@/lib/rangeTint';

/** Today's glow in a glucose zone's colour (components/useRangeTint.ts). */
export type Tint = { range: Range; color: string };

// Each season's quiet ground, drawn here: one 56×56 tile, repeated like the dots.
// `line`: stroked rather than filled.
const TILE = 56;
const GROUND: Record<Season, { d: string; line?: boolean }> = {
  // Petals
  printemps: { d: 'M14 9c3 0 3 5 0 5s-3-5 0-5zm5 5c0 3-5 3-5 0s5-3 5 0zm-5 5c-3 0-3-5 0-5s3 5 0 5zm-5-5c0-3 5-3 5 0s-5 3-5 0zM42 38a2 2 0 1 0 .1 0z' },
  // Water
  ete: { d: 'M4 16q6-6 12 0t12 0M32 44q6-6 12 0t12 0', line: true },
  // Leaves
  automne: { d: 'M10 8c7 0 11 4 11 11-7 0-11-4-11-11zM46 34c0 6-3 10-10 11-1-7 3-10 10-11z' },
  // Flakes
  hiver: { d: 'M14 8v12M8.8 11l10.4 6M8.8 17l10.4-6M42 37v8M38.5 39l7 4M38.5 43l7-4', line: true },
};


/**
 * The quiet texture behind every screen: a faint dot grid that fades out
 * downwards and two very soft colour fields (accent at the top right, warm at
 * the bottom left). It sits outside the scroll view, so it never moves or
 * repaints while scrolling, and it has no animation (nothing to reduce for
 * prefers-reduced-motion). Pure CSS on the web, SVG on native; hidden from
 * screen readers and from touches.
 */
export function Backdrop({ tint }: { tint?: Tint | null }) {
  const look = useLook();
  const paint = usePaint();
  const mode = useColorScheme() === 'dark' ? 'dark' : 'light';
  const c = paletteOf(paint, mode);
  const season = seasonDrawn(paint);
  const textured = look.ground === 'points';
  const dots = textured && !season;
  const ground = textured && season ? GROUND[season] : null;
  const glowA = tint ? rgba(tint.color, TINT_ALPHA[mode].top) : c.glowA;
  const glowB = tint ? rgba(tint.color, TINT_ALPHA[mode].bottom) : c.glowB;
  const faint = rgba(c.accentText, 0.09);
  if (Platform.OS === 'web') {
    const layer = { position: 'absolute', inset: 0, pointerEvents: 'none' } as const;
    return createElement(
      'div',
      { 'aria-hidden': true, 'data-backdrop': '', 'data-tint': tint?.range, style: { ...layer, overflow: 'hidden', zIndex: 0 } },
      createElement('div', {
        style: {
          ...layer,
          backgroundImage: [
            // The status bar takes the page colour (ThemeColor): the glow fades in below it, not against it.
            `linear-gradient(to bottom, ${c.bg} 0, transparent 72px)`,
            `radial-gradient(70% 42% at 100% 0%, ${glowA}, transparent 72%)`,
            `radial-gradient(60% 38% at 0% 100%, ${glowB}, transparent 70%)`,
          ].join(', '),
        },
      }),
      (dots || ground) && createElement('div', {
        'data-ground': ground ? season : 'points',
        style: {
          ...layer,
          ...(ground
            ? { backgroundImage: tileUrl(ground, faint), backgroundSize: `${TILE}px ${TILE}px` }
            : { backgroundImage: `radial-gradient(${c.dot} 1px, transparent 1.5px)`, backgroundSize: '22px 22px', backgroundPosition: '11px 11px' }),
          maskImage: 'linear-gradient(to bottom, #000 0%, rgba(0,0,0,0.5) 45%, transparent 85%)',
          WebkitMaskImage: 'linear-gradient(to bottom, #000 0%, rgba(0,0,0,0.5) 45%, transparent 85%)',
        },
      }),
    );
  }
  return (
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={StyleSheet.absoluteFill}>
      <Svg width="100%" height="100%">
        <Defs>
          <RadialGradient id="ga" cx="100%" cy="0%" rx="70%" ry="42%">
            <Stop offset="0" stopColor={glowA} />
            <Stop offset="0.72" stopColor={glowA} stopOpacity={0} />
          </RadialGradient>
          <RadialGradient id="gb" cx="0%" cy="100%" rx="60%" ry="38%">
            <Stop offset="0" stopColor={glowB} />
            <Stop offset="0.7" stopColor={glowB} stopOpacity={0} />
          </RadialGradient>
          <Pattern id="dots" width={22} height={22} patternUnits="userSpaceOnUse">
            <Circle cx={11} cy={11} r={1} fill={c.dot} />
          </Pattern>
          {ground ? (
            <Pattern id="ground" width={TILE} height={TILE} patternUnits="userSpaceOnUse">
              <Path d={ground.d} {...(ground.line ? { fill: 'none', stroke: faint, strokeWidth: 1.5, strokeLinecap: 'round' } : { fill: faint })} />
            </Pattern>
          ) : null}
        </Defs>
        {dots || ground ? <Rect width="100%" height="45%" fill={ground ? 'url(#ground)' : 'url(#dots)'} /> : null}
        <Rect width="100%" height="100%" fill="url(#ga)" />
        <Rect width="100%" height="100%" fill="url(#gb)" />
      </Svg>
    </View>
  );
}

function tileUrl(g: { d: string; line?: boolean }, color: string): string {
  const paint = g.line ? `fill="none" stroke="${color}" stroke-width="1.5" stroke-linecap="round"` : `fill="${color}"`;
  return `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${TILE}" height="${TILE}"><path d="${g.d}" ${paint}/></svg>`)}")`;
}
