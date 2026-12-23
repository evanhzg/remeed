import { useId } from 'react';
import Svg, { Defs, LinearGradient, Path, Stop } from 'react-native-svg';
import { usePalette } from '@/components/ui';
import { useWorn } from '@/lib/designStore';
import { MARKS } from '@/lib/pieces';

/** The ✱ of the meeds, or the shape opened with them, in the metallic accent (like the broken-off piece of the design mark). */
export function MeedMark({ size, shape }: { size: number; shape?: keyof typeof MARKS }) {
  const worn = useWorn('mark');
  const mark = MARKS[shape ?? worn ?? 'etoile'];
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
      <Path d={mark.d} fill={mark.fill ? `url(#${id})` : 'none'} {...(mark.width ? { stroke: `url(#${id})`, strokeWidth: mark.width, strokeLinecap: 'round' as const } : {})} />
    </Svg>
  );
}
