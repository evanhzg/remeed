import { type Href, router } from 'expo-router';
import { Pressable, View } from 'react-native';
import { MeedMark } from '@/components/MeedMark';
import { Body, Card, Icon, Mono, usePalette } from '@/components/ui';
import { font, space } from '@/constants/theme';
import { t } from '@/lib/i18n';
import { balance } from '@/lib/meeds';
import { useMeeds } from '@/lib/meedsStore';

/** The meeds counter, the way to their page. In Réglages only, next to "remeed design". */
export function MeedsLink() {
  const c = usePalette();
  const n = useMeeds((s) => balance(s.meeds));
  return (
    <Pressable accessibilityRole="link" accessibilityLabel={t.meeds.count(n)} onPress={() => router.push('/meeds' as Href)}>
      {({ pressed }) => (
        <Card testID="meeds-link" style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, backgroundColor: pressed ? c.accentSoft : c.surface }}>
          <View style={{ width: 28, alignItems: 'center' }}>
            <MeedMark size={22} />
          </View>
          <Body style={{ flex: 1, fontFamily: font.textMedium }}>{t.meeds.name}</Body>
          <Mono style={{ fontSize: 16 }}>{n}</Mono>
          <Icon name="chevron-forward" size={16} color={c.muted} />
        </Card>
      )}
    </Pressable>
  );
}
