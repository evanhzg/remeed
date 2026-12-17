import { type Href, router } from 'expo-router';
import { Pressable, View } from 'react-native';
import { Body, Card, Icon, Mono, Muted, usePalette } from '@/components/ui';
import { font, space } from '@/constants/theme';
import { useDesign } from '@/lib/designStore';
import { tde } from '@/lib/designText';

/** The way to "remeed design", with why it is mentioned here. In Réglages only: never on a page about health. */
export function DesignLink({ text }: { text?: string }) {
  const c = usePalette();
  const active = useDesign();
  return (
    <Pressable accessibilityRole="link" accessibilityLabel="remeed design" onPress={() => router.push('/design' as Href)}>
      {({ pressed }) => (
        <Card testID="design-link" style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, backgroundColor: pressed ? c.accentSoft : c.surface }}>
          <Icon name="color-palette-outline" size={22} color={c.accentText} />
          <View style={{ flex: 1, gap: 2 }}>
            <Body style={{ fontFamily: font.textMedium }}>remeed design</Body>
            <Muted style={{ fontSize: 13 }}>{text ?? tde.open}</Muted>
          </View>
          {active ? <Mono style={{ fontSize: 12, color: c.success }}>{tde.on}</Mono> : null}
          <Icon name="chevron-forward" size={16} color={c.muted} />
        </Card>
      )}
    </Pressable>
  );
}
