import { type Href, router } from 'expo-router';
import { Pressable, View } from 'react-native';
import { BrandMark } from '@/components/BrandMark';
import { DesignName } from '@/components/DesignName';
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
          <BrandMark size={28} design />
          <View style={{ flex: 1, gap: 2 }}>
            <Body style={{ fontFamily: font.textMedium }}>
              <DesignName>remeed design</DesignName>
            </Body>
            <Muted style={{ fontSize: 13 }}>
              <DesignName>{text ?? tde.open}</DesignName>
            </Muted>
          </View>
          {active ? <Mono style={{ fontSize: 12, color: c.success }}>{tde.on}</Mono> : null}
          <Icon name="chevron-forward" size={16} color={c.muted} />
        </Card>
      )}
    </Pressable>
  );
}
