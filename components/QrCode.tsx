import { View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

/** Always black on white with its margin, in dark mode too: that is what cameras read. */
export function QrCode({ matrix, size, label }: { matrix: boolean[][]; size: number; label: string }) {
  const n = matrix.length + 8;
  // One run of dark squares, one rectangle: no hairlines between neighbours.
  const run = (row: boolean[], from: number) => {
    const end = row.indexOf(false, from);
    return (end === -1 ? row.length : end) - from;
  };
  const d = matrix.map((row, r) => row.map((dark, c) => (dark && !row[c - 1] ? `M${c + 4} ${r + 4}h${run(row, c)}v1h-${run(row, c)}z` : '')).join('')).join('');
  return (
    <View role="img" aria-label={label} testID="qr" style={{ backgroundColor: '#ffffff', borderRadius: 12, overflow: 'hidden', alignSelf: 'center' }}>
      <Svg width={size} height={size} viewBox={`0 0 ${n} ${n}`}>
        <Path d={d} fill="#000000" />
      </Svg>
    </View>
  );
}
