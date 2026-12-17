import Svg, { Path } from 'react-native-svg';
import { usePalette } from '@/components/ui';
import { BRAND, BRAND_CREAM, BRAND_INK, BRAND_MARKS } from '@/lib/brand';
import { useColorScheme } from '@/components/useColorScheme';

/** The flat mark. Dark theme: a cream tablet with the marks cut out of it. */
export function BrandMark({ size }: { size: number }) {
  const c = usePalette();
  const dark = useColorScheme() === 'dark';
  return (
    <Svg width={size} height={size} viewBox="0 0 512 512" accessibilityLabel="remeed">
      <Path d={BRAND.pill + BRAND.piece} fill={dark ? BRAND_CREAM : BRAND_INK} />
      <Path d={BRAND_MARKS} fillRule="evenodd" fill={dark ? c.bg : BRAND_CREAM} />
    </Svg>
  );
}
