import { useId } from 'react';
import Svg, { Defs, LinearGradient, Path, Stop } from 'react-native-svg';
import { usePalette } from '@/components/ui';
import { BRAND, BRAND_CREAM, BRAND_INK, BRAND_MARKS } from '@/lib/brand';
import { useColorScheme } from '@/components/useColorScheme';

/** The flat mark. Dark theme: a cream tablet with the marks cut out of it. `design`: its broken-off piece in the same accent, as a soft shade: the sharp glint is for the word only. */
export function BrandMark({ size, design }: { size: number; design?: boolean }) {
  const c = usePalette();
  const dark = useColorScheme() === 'dark';
  const id = `metal-${useId().replace(/[^\w-]/g, '')}`;
  const body = dark ? BRAND_CREAM : BRAND_INK;
  const [base, sheen] = c.metal;
  return (
    <Svg width={size} height={size} viewBox="0 0 512 512" accessibilityLabel="remeed">
      {design ? (
        <Defs>
          <LinearGradient id={id} x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={sheen} />
            <Stop offset="1" stopColor={base} />
          </LinearGradient>
        </Defs>
      ) : null}
      <Path d={BRAND.pill} fill={body} />
      <Path d={BRAND.piece} fill={design ? `url(#${id})` : body} />
      <Path d={BRAND_MARKS} fillRule="evenodd" fill={dark ? c.bg : BRAND_CREAM} />
    </Svg>
  );
}
