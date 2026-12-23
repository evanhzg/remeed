import { router, useLocalSearchParams } from 'expo-router';
import { type ReactNode, useCallback, useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import { cardInfo, ItemCard } from '@/components/ItemCard';
import { PageTabs } from '@/components/PageTabs';
import { PacksSheet } from '@/components/Packs';
import { PouchesTab, useToPutBack } from '@/components/Pouches';
import { ScanSheet } from '@/components/ScanSheet';
import { SharedStock, StockSides } from '@/components/SharedStock';
import { SortChips, StockList, ViewToggle } from '@/components/StockList';
import { Button, Empty, Eyebrow, IconButton, Mono, Row, Screen, TopBar, useIsDesktop, usePalette } from '@/components/ui';
import { UndoToast } from '@/components/UndoToast';
import { space } from '@/constants/theme';
import { t, tnav, tpk, tsv } from '@/lib/i18n';
import { tpo } from '@/lib/pouchesText';
import { stockSummary } from '@/lib/stockView';
import { tscan } from '@/lib/scanText';
import { useDiabetes } from '@/lib/diabetesStore';
import { sortByUrgency } from '@/lib/predict';
import { useNavPrefs } from '@/lib/navPrefsStore';
import { useStore } from '@/lib/store';
import { useMe } from '@/lib/circleApi';
import { sideOf } from '@/lib/household';
import { useHosts } from '@/lib/householdApi';
import { useHousehold } from '@/lib/householdStore';

/** My stock, or the one of someone who shares theirs with me: the side last chosen on this device. */
export default function Stock() {
  const me = useMe();
  const hosts = useHosts(me?.id);
  const side = sideOf(useHousehold((s) => s.side), hosts);
  // "Ouvrir le stock" in someone's space: /stock?chez=<id>, dropped at once.
  const { chez } = useLocalSearchParams<{ chez?: string }>();
  useEffect(() => {
    if (!chez) return;
    useHousehold.getState().setSide(chez);
    router.setParams({ chez: undefined });
  }, [chez]);
  const sides = hosts.length ? <StockSides hosts={hosts} side={side?.id ?? null} /> : null;
  return me && side ? <SharedStock key={side.id} host={side} me={me.id} sides={sides} /> : <MyStock sides={sides} />;
}

function MyStock({ sides }: { sides: ReactNode }) {
  const c = usePalette();
  const items = useStore((s) => s.items);
  const entries = useDiabetes((s) => s.entries);
  const sorted = useMemo(() => sortByUrgency(items), [items]);
  const desk = useIsDesktop();
  const list = useNavPrefs((p) => p.stockList);
  const sort = useNavPrefs((p) => p.stockSort);
  const { pack, tab } = useLocalSearchParams<{ pack?: string; tab?: string }>();
  const part = tab === 'pouches' ? 'pouches' : 'stock';
  const toPut = useToPutBack();
  const [packs, setPacks] = useState(false);
  const [scan, setScan] = useState(false);
  const [added, setAdded] = useState<{ name: string; ids: string[] } | null>(null);
  const hideToast = useCallback(() => setAdded(null), []);
  // Quick add opens /stock?pack=1; dropped at once so the next tap opens it again.
  useEffect(() => {
    if (!pack) return;
    setPacks(true);
    router.setParams({ pack: undefined });
  }, [pack]);
  // What needs buying or changing first, then the rest.
  const attention = sorted.filter((i) => cardInfo(i, entries).level !== 'ok');
  const groups = [
    { key: 'due', label: tsv.toDo, items: attention },
    { key: 'ok', label: tsv.fine, items: sorted.filter((i) => !attention.includes(i)) },
  ].filter((g) => g.items.length > 0);
  const count = list ? tsv.summary(stockSummary(items).total, stockSummary(items).low) : tnav.items(sorted.length);

  return (
    <View style={{ flex: 1 }}>
      <Screen>
        <TopBar title={t.stock} eyebrow={sorted.length > 0 ? count : undefined} actions={<IconButton icon="barcode-outline" label={tscan.scan} onPress={() => setScan(true)} />} />
        {sides}
        <PageTabs tabs={[{ key: 'stock', label: tpo.stock }, { key: 'pouches', label: toPut ? tpo.tabCount(toPut) : tpo.tab }]} value={part} onChange={(k) => router.setParams({ tab: k === 'stock' ? undefined : k })} />
        {part === 'pouches' ? <PouchesTab /> : null}
        {part === 'stock' && sorted.length > 0 && (
          <View style={{ gap: space.sm }}>
            <Row style={{ gap: space.sm }}>
              <ViewToggle list={list} onChange={(on) => useNavPrefs.getState().setStockList(on)} />
              <View style={{ flex: 1 }} />
              <Button compact variant="soft" icon="gift-outline" label={tpk.title} onPress={() => setPacks(true)} />
              <Button compact variant="soft" icon="add" label={t.add} onPress={() => router.push('/add')} />
            </Row>
            {list && <SortChips value={sort} onChange={(k) => useNavPrefs.getState().setStockSort(k)} />}
          </View>
        )}
        {part === 'pouches' ? null : sorted.length === 0 ? (
          <Empty icon="cube-outline" scene="blister" title={t.emptyStock} action={<Button icon="add" label={t.addFirst} onPress={() => router.push('/add')} />} />
        ) : list ? (
          <StockList items={items} sort={sort} />
        ) : (
          groups.map((g) => (
            <View key={g.key} style={{ gap: space.sm }}>
              {groups.length > 1 ? (
                <Row style={{ justifyContent: 'space-between' }}>
                  <Eyebrow>{g.label}</Eyebrow>
                  <Mono style={{ color: c.muted, fontSize: 13 }}>{g.items.length}</Mono>
                </Row>
              ) : null}
              <View style={{ gap: space.sm, ...(desk ? { flexDirection: 'row', flexWrap: 'wrap' } : {}) }}>
                {g.items.map((i) => (
                  <View key={i.id} style={desk ? { width: '49.5%' } : undefined}>
                    <ItemCard item={i} slim={g.key === 'ok' && !desk} />
                  </View>
                ))}
              </View>
            </View>
          ))
        )}
      </Screen>
      <ScanSheet open={scan} onClose={() => setScan(false)} target={{ kind: 'stock' }} />
      <PacksSheet open={packs} onClose={() => setPacks(false)} onAdded={(name, ids) => ids.length && setAdded({ name, ids })} />
      {added ? <UndoToast text={tpk.added(added.name)} action={tpk.undo} onUndo={() => useStore.getState().undoMoves(added.ids)} onDone={hideToast} /> : null}
    </View>
  );
}
