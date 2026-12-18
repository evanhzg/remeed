import { createElement } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import Svg, { Circle, Defs, Pattern, RadialGradient, Rect, Stop } from 'react-native-svg';
import { useColorScheme } from '@/components/useColorScheme';
import { PALETTES } from '@/constants/theme';
import { useLook } from '@/lib/designStore';

/**
 * The quiet texture behind every screen: a faint dot grid that fades out
 * downwards and two very soft colour fields (accent at the top right, warm at
 * the bottom left). It sits outside the scroll view, so it never moves or
 * repaints while scrolling, and it has no animation (nothing to reduce for
 * prefers-reduced-motion). Pure CSS on the web, SVG on native; hidden from
 * screen readers and from touches.
 */
export function Backdrop() {
  const look = useLook();
  const c = PALETTES[look.colors][useColorScheme()];
  const dots = look.ground === 'points';
  if (Platform.OS === 'web') {
    const layer = { position: 'absolute', inset: 0, pointerEvents: 'none' } as const;
    return createElement(
      'div',
      { 'aria-hidden': true, 'data-backdrop': '', style: { ...layer, overflow: 'hidden', zIndex: 0 } },
      createElement('div', {
        style: {
          ...layer,
          backgroundImage: [
            // The status bar takes the page colour (ThemeColor): the glow fades in below it, not against it.
            `linear-gradient(to bottom, ${c.bg} 0, transparent 72px)`,
            `radial-gradient(70% 42% at 100% 0%, ${c.glowA}, transparent 72%)`,
            `radial-gradient(60% 38% at 0% 100%, ${c.glowB}, transparent 70%)`,
          ].join(', '),
        },
      }),
      dots && createElement('div', {
        style: {
          ...layer,
          backgroundImage: `radial-gradient(${c.dot} 1px, transparent 1.5px)`,
          backgroundSize: '22px 22px',
          backgroundPosition: '11px 11px',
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
            <Stop offset="0" stopColor={c.glowA} />
            <Stop offset="0.72" stopColor={c.glowA} stopOpacity={0} />
          </RadialGradient>
          <RadialGradient id="gb" cx="0%" cy="100%" rx="60%" ry="38%">
            <Stop offset="0" stopColor={c.glowB} />
            <Stop offset="0.7" stopColor={c.glowB} stopOpacity={0} />
          </RadialGradient>
          <Pattern id="dots" width={22} height={22} patternUnits="userSpaceOnUse">
            <Circle cx={11} cy={11} r={1} fill={c.dot} />
          </Pattern>
        </Defs>
        {dots ? <Rect width="100%" height="45%" fill="url(#dots)" /> : null}
        <Rect width="100%" height="100%" fill="url(#ga)" />
        <Rect width="100%" height="100%" fill="url(#gb)" />
      </Svg>
    </View>
  );
}
