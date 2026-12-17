import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import { ItemCard } from '@/components/ItemCard';
import { PacksSheet } from '@/components/Packs';
import { Button, Empty, Eyebrow, Row, Screen, TopBar, useIsDesktop } from '@/components/ui';
import { UndoToast } from '@/components/UndoToast';
import { space } from '@/constants/theme';
import { t, tnav, tpk } from '@/lib/i18n';
import { sortByUrgency } from '@/lib/predict';
import { useStore } from '@/lib/store';

export default function Stock() {
  const items = useStore((s) => s.items);
  const sorted = useMemo(() => sortByUrgency(items), [items]);
  const desk = useIsDesktop();
  const { pack } = useLocalSearchParams<{ pack?: string }>();
  const [packs, setPacks] = useState(false);
  const [added, setAdded] = useState<{ name: string; ids: string[] } | null>(null);
  const hideToast = useCallback(() => setAdded(null), []);
  // Quick add opens /stock?pack=1; dropped at once so the next tap opens it again.
  useEffect(() => {
    if (!pack) return;
    setPacks(true);
    router.setParams({ pack: undefined });
  }, [pack]);
  const packsButton = <Button compact variant="soft" icon="gift-outline" label={tpk.title} onPress={() => setPacks(true)} />;

  return (
    <View style={{ flex: 1 }}>
      <Screen>
        <TopBar title={t.stock} />
        {sorted.length > 0 && (
          <Row style={{ justifyContent: 'space-between' }}>
            <Eyebrow>{tnav.items(sorted.length)}</Eyebrow>
            <Row style={{ gap: space.sm }}>
              {packsButton}
              <Button compact variant="soft" icon="add" label={t.add} onPress={() => router.push('/add')} />
            </Row>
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
      <PacksSheet open={packs} onClose={() => setPacks(false)} onAdded={(name, ids) => ids.length && setAdded({ name, ids })} />
      {added ? <UndoToast text={tpk.added(added.name)} action={tpk.undo} onUndo={() => useStore.getState().undoMoves(added.ids)} onDone={hideToast} /> : null}
    </View>
  );
}
