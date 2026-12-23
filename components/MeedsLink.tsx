import { type Href, router } from 'expo-router';
import { Pressable, View } from 'react-native';
import { MeedMark } from '@/components/MeedMark';
import { Body, Card, Icon, Mono, Muted, usePalette } from '@/components/ui';
import { font, space } from '@/constants/theme';
import { useDesign } from '@/lib/designStore';
import { t } from '@/lib/i18n';
import { useBalance } from '@/lib/meedsStore';
import { tpi } from '@/lib/piecesText';

/** On the "remeed design" page, the way to the meeds; the count with the plan only. In Réglages: components/RewardTiles.tsx. */
export function MeedsLink() {
  const c = usePalette();
  const n = useBalance();
  const plan = useDesign();
  return (
    <Pressable accessibilityRole="link" accessibilityLabel={plan ? t.meeds.count(n) : `${t.meeds.name}, ${tpi.link}`} onPress={() => router.push('/meeds' as Href)}>
      {({ pressed }) => (
        <Card testID="meeds-link" style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, backgroundColor: pressed ? c.accentSoft : c.surface }}>
          <View style={{ width: 28, alignItems: 'center' }}>
            <MeedMark size={22} />
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <Body style={{ fontFamily: font.textMedium }}>{t.meeds.name}</Body>
            {plan ? null : <Muted style={{ fontSize: 13 }}>{tpi.link}</Muted>}
          </View>
          {plan ? <Mono style={{ fontSize: 16 }}>{n}</Mono> : null}
          <Icon name="chevron-forward" size={16} color={c.muted} />
        </Card>
      )}
    </Pressable>
  );
}
