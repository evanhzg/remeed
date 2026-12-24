import Svg, { Circle, Path } from 'react-native-svg';
import { usePalette } from '@/components/ui';

/** The mouth, from very low to very good. */
const MOUTH = ['M13 29.5 Q20 22 27 29.5', 'M14 28 Q20 24 26 28', 'M14 27 H26', 'M14 25.5 Q20 30 26 25.5', 'M12.5 24 Q20 33.5 27.5 24'];

/** One of five faces (1 very low, 5 very good). Decoration: the word beside it says the same. */
export function MoodFace({ level, size = 40, on, color }: { level: number; size?: number; on?: boolean; /** Its own, instead of the accent. */ color?: string }) {
  const c = usePalette();
  const ink = color ? c.surface : on ? c.onAccent : c.ink2;
  return (
    <Svg width={size} height={size} viewBox="0 0 40 40" aria-hidden>
      <Circle cx={20} cy={20} r={19} fill={color ?? (on ? c.accent : c.bgMuted)} />
      <Circle cx={14} cy={16.5} r={2.1} fill={ink} />
      <Circle cx={26} cy={16.5} r={2.1} fill={ink} />
      <Path d={MOUTH[level - 1]} stroke={ink} strokeWidth={2.4} strokeLinecap="round" fill="none" />
    </Svg>
  );
}
