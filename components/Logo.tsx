import { Text, View } from 'react-native';
import { BrandMark } from '@/components/BrandMark';
import { usePalette } from '@/components/ui';
import { font, space } from '@/constants/theme';
import { useDesign } from '@/lib/designStore';

/** The app's logo; with "remeed design", its broken-off piece takes the colour of the look. */
export function Logo({ size: px = 34, word = true }: { size?: number; word?: boolean }) {
  const c = usePalette();
  const design = useDesign();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
      <BrandMark size={px} design={design} />
      {word && <Text style={{ fontFamily: font.displayHeavy, fontSize: px * 0.72, color: c.ink, letterSpacing: -0.8 }}>remeed</Text>}
    </View>
  );
}
