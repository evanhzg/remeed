import { router } from 'expo-router';
import { useMemo } from 'react';
import { View } from 'react-native';
import { ItemCard } from '@/components/ItemCard';
import { Button, Empty, Eyebrow, Row, Screen, TopBar, useIsDesktop } from '@/components/ui';
import { space } from '@/constants/theme';
import { t, tnav } from '@/lib/i18n';
import { sortByUrgency } from '@/lib/predict';
import { useStore } from '@/lib/store';

export default function Stock() {
  const items = useStore((s) => s.items);
  const sorted = useMemo(() => sortByUrgency(items), [items]);
  const desk = useIsDesktop();

  return (
    <Screen>
      <TopBar title={t.stock} />
      {sorted.length > 0 && (
        <Row style={{ justifyContent: 'space-between' }}>
          <Eyebrow>{tnav.items(sorted.length)}</Eyebrow>
          <Button compact variant="soft" icon="add" label={t.add} onPress={() => router.push('/add')} />
        </Row>
      )}
      {sorted.length === 0 ? (
        <Empty icon="cube-outline" title={t.emptyStock} action={<Button icon="add" label={t.addFirst} onPress={() => router.push('/add')} />} />
      ) : (
        <View style={{ gap: space.sm, flexDirection: desk ? 'row' : 'column', flexWrap: 'wrap' }}>
          {sorted.map((i) => (
            <View key={i.id} style={desk ? { width: '49.5%' } : undefined}>
              <ItemCard item={i} />
            </View>
          ))}
        </View>
      )}
    </Screen>
  );
}
