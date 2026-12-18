import { useId } from 'react';
import Svg, { Defs, LinearGradient, Path, Stop } from 'react-native-svg';
import { usePalette } from '@/components/ui';

/** The ✱ of the meeds, in the metallic accent (like the broken-off piece of the design mark). */
export function MeedMark({ size }: { size: number }) {
  const [base, sheen] = usePalette().metal;
  const id = `meed-${useId().replace(/[^\w-]/g, '')}`;
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" aria-hidden>
      <Defs>
        <LinearGradient id={id} x1="0" y1="0" x2="24" y2="24" gradientUnits="userSpaceOnUse">
          <Stop offset="0" stopColor={sheen} />
          <Stop offset="1" stopColor={base} />
        </LinearGradient>
      </Defs>
      <Path d="M12 3v18M4.2 7.5l15.6 9M19.8 7.5l-15.6 9" stroke={`url(#${id})`} strokeWidth={4} strokeLinecap="round" />
    </Svg>
  );
}
