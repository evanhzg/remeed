import { Text, View } from 'react-native';
import { BrandMark } from '@/components/BrandMark';
import { usePalette } from '@/components/ui';
import { font, space } from '@/constants/theme';

export function Logo({ size: px = 34, word = true }: { size?: number; word?: boolean }) {
  const c = usePalette();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
      <BrandMark size={px} />
      {word && <Text style={{ fontFamily: font.displayHeavy, fontSize: px * 0.72, color: c.ink, letterSpacing: -0.8 }}>remeed</Text>}
    </View>
  );
}
