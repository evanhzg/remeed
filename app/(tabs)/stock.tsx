import { type Href, router, useLocalSearchParams } from 'expo-router';
import { usePeople } from '@/lib/peopleStore';
import { shareText } from '@/lib/share';
import { stockText } from '@/lib/stockShare';
import { PersonSwitch, useShowName } from '@/components/People';
import { tfor } from '@/lib/forText';
import { isShown } from '@/lib/people';
import { useShowFor } from '@/lib/showForStore';
import { type ReactNode, useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import { cardInfo, ItemCard } from '@/components/ItemCard';
import { PageTabs } from '@/components/PageTabs';
import { PacksSheet } from '@/components/Packs';
import { PouchesTab, useToPutBack } from '@/components/Pouches';
import { ScanSheet } from '@/components/ScanSheet';
import { SharedStock, StockSides } from '@/components/SharedStock';
import { SortChips, StockList, StockSearch, ViewToggle } from '@/components/StockList';
import { Button, CardGrid, Empty, Eyebrow, IconButton, Mono, Muted, Row, Screen, TopBar, useIsDesktop, usePalette } from '@/components/ui';
import { space } from '@/constants/theme';
import { warmReader } from '@/lib/barcodeReader';
import { t, tName, tnav, tpk, tsv } from '@/lib/i18n';
import { useHasDiabetes } from '@/lib/careStore';
import { tpo } from '@/lib/pouchesText';
import { SEARCH_ABOVE, searchStock, stockSummary } from '@/lib/stockView';
import { tscan } from '@/lib/scanText';
import { typeOf } from '@/lib/itemTypes';
import { listKindFor } from '@/lib/lists';
import { trx } from '@/lib/rxText';
import { useDiabetes } from '@/lib/diabetesStore';
import { sortByUrgency } from '@/lib/predict';
import { useNavPrefs } from '@/lib/navPrefsStore';
import { useStore } from '@/lib/store';
import { useSee } from '@/lib/useSee';
import { useMe } from '@/lib/circleApi';
import { sideOf } from '@/lib/household';
import { useHosts } from '@/lib/householdApi';
import { useHousehold } from '@/lib/householdStore';
import { undoable } from '@/lib/undo';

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
  const everyone = useStore((s) => s.items);
  // One person's things only, when chosen on the switch (Plan and Lists follow the same choice).
  const show = useShowFor();
  const showName = useShowName(show);
  const mainSet = usePeople((p) => !!p.people?.main.name);
  const [shared, setShared] = useState(false);
  // "Copié" is about what was shown then: gone with another choice, or after a while.
  useEffect(() => setShared(false), [show]);
  useEffect(() => {
    if (!shared) return;
    const id = setTimeout(() => setShared(false), 6000);
    return () => clearTimeout(id);
  }, [shared]);
  const items = useMemo(() => everyone.filter((i) => isShown(show, i.for)), [everyone, show]);
  const entries = useDiabetes((s) => s.entries);
  const moves = useStore((s) => s.moves);
  const see = useSee();
  const sorted = sortByUrgency(items, Date.now(), see);
  const desk = useIsDesktop();
  const list = useNavPrefs((p) => p.stockList);
  const chosen = useNavPrefs((p) => p.stockSort);
  const diabetes = useHasDiabetes();
  const sort = chosen === 'diabetes' && !diabetes ? 'urgency' : chosen;
  const [query, setQuery] = useState('');
  const long = items.length > SEARCH_ABOVE;
  const q = long ? query.trim() : '';
  const found = searchStock(items, q, tName);
  const shown = searchStock(sorted, q, tName);
  const { pack, tab } = useLocalSearchParams<{ pack?: string; tab?: string }>();
  const part = tab === 'pouches' ? 'pouches' : 'stock';
  const toPut = useToPutBack();
  const [packs, setPacks] = useState(false);
  const [scan, setScan] = useState(false);
  // Scanning starts here: the reader is fetched ahead, to work later with no network.
  useEffect(warmReader, []);
  // Quick add opens /stock?pack=1; dropped at once so the next tap opens it again.
  useEffect(() => {
    if (!pack) return;
    setPacks(true);
    router.setParams({ pack: undefined });
  }, [pack]);
  // What needs buying or changing first, then the rest.
  const attention = shown.filter((i) => cardInfo(i, entries, moves).level !== 'ok');
  const groups = [
    { key: 'due', label: tsv.toDo, items: attention },
    { key: 'ok', label: tsv.fine, items: shown.filter((i) => !attention.includes(i)) },
  ].filter((g) => g.items.length > 0);
  const count = list ? tsv.summary(items.length, stockSummary(items, Date.now(), see).low) : tnav.items(sorted.length);

  return (
    <View style={{ flex: 1 }}>
      <Screen spread>
        <TopBar title={t.stock} eyebrow={sorted.length > 0 ? count : undefined} actions={<IconButton caption icon="barcode-outline" label={tscan.scan} onPress={() => setScan(true)} />} />
        {sides}
        <PageTabs tabs={[{ key: 'stock', label: tpo.stock }, { key: 'pouches', label: toPut ? tpo.tabCount(toPut) : tpo.tab }]} value={part} onChange={(k) => router.setParams({ tab: k === 'stock' ? undefined : k })} />
        {part === 'pouches' ? <PouchesTab /> : null}
        {part === 'stock' && everyone.length > 0 ? <PersonSwitch /> : null}
        {part === 'stock' && sorted.length > 0 && (
          <View style={{ gap: space.sm }}>
            <Row style={{ gap: space.sm, flexWrap: 'wrap' }}>
              <ViewToggle list={list} onChange={(on) => useNavPrefs.getState().setStockList(on)} />
              {/* The two together: with no room beside the toggle, they go under it as a pair. */}
              <Row style={{ gap: space.sm, flexWrap: 'wrap', marginLeft: 'auto', justifyContent: 'flex-end', flexShrink: 1, maxWidth: '100%' }}>
                <Button compact variant="soft" icon="gift-outline" label={tpk.title} onPress={() => setPacks(true)} />
                <Button compact variant="soft" icon="add" label={t.add} onPress={() => router.push('/add')} />
              </Row>
            </Row>
            <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
              {items.some((i) => listKindFor(typeOf(i), i.name) === 'pharmacy') ? (
                <Button compact variant="ghost" icon="receipt-outline" label={trx.title} onPress={() => router.push('/prescriptions' as Href)} />
              ) : null}
              {/* For someone with no account: what is left, until when, and what to buy, of what is shown. */}
              <Button compact variant="ghost" icon="share-outline" label={tfor.shareStock} onPress={() => void shareText(tfor.shareStock, stockText({ items, entries, moves, now: Date.now(), who: show === 'all' || (show === 'main' && !mainSet) ? undefined : showName })).then(setShared, () => setShared(false))} />
            </Row>
            {shared ? <Muted role="status">{tfor.shared}</Muted> : null}
            {long ? <StockSearch value={query} onChange={setQuery} /> : null}
            {list && <SortChips value={sort} diabetes={diabetes} onChange={(k) => useNavPrefs.getState().setStockSort(k)} />}
            {q && !shown.length ? <Muted>{tsv.noMatch(q)}</Muted> : null}
          </View>
        )}
        {part === 'pouches' ? null : sorted.length === 0 && everyone.length > 0 ? (
          <Muted>{tfor.nothingFor(showName)}</Muted>
        ) : sorted.length === 0 ? (
          <Empty icon="cube-outline" scene="blister" title={t.emptyStock} action={<Button icon="add" label={t.addFirst} onPress={() => router.push('/add')} />} />
        ) : list ? (
          <StockList items={found} sort={sort} />
        ) : (
          groups.map((g) => (
            <View key={g.key} style={{ gap: space.sm }}>
              {groups.length > 1 ? (
                <Row style={{ justifyContent: 'space-between' }}>
                  <Eyebrow>{g.label}</Eyebrow>
                  <Mono style={{ color: c.muted, fontSize: 13 }}>{g.items.length}</Mono>
                </Row>
              ) : null}
              <CardGrid>
                {g.items.map((i) => (
                  <ItemCard key={i.id} item={i} slim={g.key === 'ok' && !desk} />
                ))}
              </CardGrid>
            </View>
          ))
        )}
      </Screen>
      <ScanSheet open={scan} onClose={() => setScan(false)} target={{ kind: 'stock' }} />
      <PacksSheet open={packs} onClose={() => setPacks(false)} onAdded={(name, ids) => ids.length && undoable(tpk.added(name), () => useStore.getState().undoMoves(ids))} />
    </View>
  );
}
