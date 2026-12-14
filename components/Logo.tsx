import { Image, Text, View } from 'react-native';
import { usePalette } from '@/components/ui';
import { font, space } from '@/constants/theme';

export function Logo({ size: px = 34, word = true }: { size?: number; word?: boolean }) {
  const c = usePalette();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
      <Image
        source={require('@/assets/images/logo-face.png')}
        accessibilityLabel="remeed"
        style={{ width: px, height: px, tintColor: c.ink }}
      />
      {word && <Text style={{ fontFamily: font.displayHeavy, fontSize: px * 0.72, color: c.ink, letterSpacing: -0.8 }}>remeed</Text>}
    </View>
  );
}
