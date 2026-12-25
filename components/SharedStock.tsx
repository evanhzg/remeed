import { type Href, router } from 'expo-router';
import { type ReactNode, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useNoteSeen } from '@/components/CircleSeen';
import { cardInfo, ItemCard } from '@/components/ItemCard';
import { ScanSheet } from '@/components/ScanSheet';
import { SortChips, StockList, StockSearch, ViewToggle } from '@/components/StockList';
import { Body, Button, Card, Empty, Eyebrow, IconButton, Mono, Muted, Row, Screen, TopBar, useIsDesktop, usePalette } from '@/components/ui';
import { font, radius, size, space } from '@/constants/theme';
import { type Host, sharedItemPath } from '@/lib/household';
import { type SharedStock as Stock, useSharedStock } from '@/lib/householdApi';
import { useHousehold } from '@/lib/householdStore';
import { thh } from '@/lib/householdText';
import { useHasDiabetes } from '@/lib/careStore';
import { t, tcircle, tcs, tnav, tName, tpk, tsv } from '@/lib/i18n';
import { useNavPrefs } from '@/lib/navPrefsStore';
import { boxWord } from '@/lib/packs';
import { type Item, sortByUrgency } from '@/lib/predict';
import { seeing, typeOf } from '@/lib/itemTypes';
import { tscan } from '@/lib/scanText';
import { tseen } from '@/lib/seenText';
import { DIABETES_TYPES, SEARCH_ABOVE, searchStock, stockSummary } from '@/lib/stockView';

/** "Le mien / Chez Ana": whose stock the tab shows. */
export function StockSides({ hosts, side }: { hosts: Host[]; side: string | null }) {
  const c = usePalette();
  const all = [{ id: null, label: thh.mine }, ...hosts.map((h) => ({ id: h.id, label: thh.at(h.name || tcircle.someone) }))];
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} accessibilityLabel={thh.sides} testID="stock-sides" style={{ flexGrow: 0, borderRadius: radius.pill, backgroundColor: c.bgMuted }} contentContainerStyle={{ flexGrow: 1, padding: 4 }}>
      {all.map((s) => {
        const on = s.id === side;
        return (
          <Pressable
            key={s.id ?? 'mine'}
            accessibilityRole="button"
            accessibilityLabel={s.label}
            aria-pressed={on}
            accessibilityState={{ selected: on }}
            onPress={() => useHousehold.getState().setSide(s.id)}
            style={{ flexGrow: 1, minWidth: 110, maxWidth: 240, height: size.tap - 4, paddingHorizontal: space.md, alignItems: 'center', justifyContent: 'center', borderRadius: radius.pill, backgroundColor: on ? c.surface : 'transparent', boxShadow: on ? c.shadowCard : undefined }}>
            <Body numberOfLines={1} style={{ fontSize: 15, fontFamily: on ? font.textMedium : font.text, color: on ? c.accentText : c.ink2 }}>{s.label}</Body>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

/** Why there is nothing to show, or what didn't go through. */
export function StockTrouble({ stock }: { stock: Stock }) {
  const c = usePalette();
  const { status, trouble } = stock;
  if (status === 'loading') return <Muted testID="stock-state">{thh.loading}</Muted>;
  if (status === 'none') return <Body testID="stock-state">{thh.noAccess}</Body>;
  if (status !== 'ready') {
    return (
      <Card style={{ gap: space.md }} testID="stock-state">
        <Body>{status === 'offline' ? thh.offline : thh.failed}</Body>
        <Row>
          <Button compact variant="soft" icon="refresh" label={thh.retry} onPress={() => void stock.load()} />
        </Row>
      </Card>
    );
  }
  if (!trouble) return null;
  return <Muted role="alert" testID="stock-trouble" style={{ color: c.danger }}>{trouble === 'offline' ? thh.notSaved : trouble === 'gone' ? thh.gone : thh.notDone}</Muted>;
}

/** Puts it on the host's own list, when they share it. */
export function SendToHost({ stock, item }: { stock: Stock; item: Item }) {
  const [busy, setBusy] = useState(false);
  const target = stock.editor ? stock.listFor(item) : null;
  if (!target) return null;
  const label = tcs.toListNamed(target.list.name);
  if (target.on) return <Button compact variant="soft" icon="checkmark" label={thh.onList} disabled style={{ flexGrow: 1 }} />;
  return (
    <Button
      compact
      variant="outline"
      icon="add"
      label={target.list.name}
      accessibilityLabel={label}
      disabled={busy}
      style={{ flexGrow: 1 }}
      onPress={() => {
        setBusy(true);
        // As on the host's phone: an item bought by the box asks for one box.
        void stock.toList(item, { text: tName(item.name), ...(item.box ? { qty: 1, unit: boxWord(item.box.label, 1, tpk.words) } : {}) }).then(() => setBusy(false));
      }}
    />
  );
}

/** The Stock tab on someone else's side: the same cards and list, read online. */
export function SharedStock({ host, me, sides }: { host: Host; me: string; sides: ReactNode }) {
  const c = usePalette();
  const desk = useIsDesktop();
  const list = useNavPrefs((p) => p.stockList);
  const chosen = useNavPrefs((p) => p.stockSort);
  const mineToo = useHasDiabetes();
  const [query, setQuery] = useState('');
  const stock = useSharedStock(host.id, me);
  const [scan, setScan] = useState(false);
  const { items, editor } = stock;
  const name = stock.name || host.name || tcircle.someone;
  const ready = stock.status === 'ready';
  const told = useNoteSeen(host.id, me, ['stock'], ready);
  const see = seeing([], stock.moves, Date.now());
  // Their stock may hold diabetes things even when I have none.
  const diabetes = mineToo || items.some((i) => DIABETES_TYPES.includes(typeOf(i)));
  const sort = chosen === 'diabetes' && !diabetes ? 'urgency' : chosen;
  const long = items.length > SEARCH_ABOVE;
  const q = long ? query.trim() : '';
  const found = searchStock(items, q, tName);
  const sorted = sortByUrgency(found, Date.now(), see);
  const attention = sorted.filter((i) => cardInfo(i, [], stock.moves).level !== 'ok');
  const groups = [
    { key: 'due', label: tsv.toDo, items: attention },
    { key: 'ok', label: tsv.fine, items: sorted.filter((i) => !attention.includes(i)) },
  ].filter((g) => g.items.length > 0);
  const { total, low } = stockSummary(items, Date.now(), see);
  const add = () => router.push(`/add?owner=${host.id}` as Href);

  return (
    <View style={{ flex: 1 }} testID="shared-stock">
      <Screen>
        <TopBar title={t.stock} eyebrow={ready && total > 0 ? (list ? tsv.summary(total, low) : tnav.items(total)) : undefined} actions={ready && editor ? <IconButton icon="barcode-outline" label={tscan.scan} onPress={() => setScan(true)} /> : undefined} />
        {sides}
        <StockTrouble stock={stock} />
        {ready && !editor ? <Muted>{thh.viewOnly}</Muted> : null}
        {ready && told ? <Muted style={{ fontSize: 13 }}>{tseen.told(name)}</Muted> : null}
        {ready && total > 0 ? (
          <View style={{ gap: space.sm }}>
            <Row style={{ gap: space.sm }}>
              <ViewToggle list={list} onChange={(on) => useNavPrefs.getState().setStockList(on)} />
              <View style={{ flex: 1 }} />
              {editor ? <Button compact variant="soft" icon="add" label={t.add} onPress={add} /> : null}
            </Row>
            {long ? <StockSearch value={query} onChange={setQuery} /> : null}
            {list && <SortChips value={sort} diabetes={diabetes} onChange={(k) => useNavPrefs.getState().setStockSort(k)} />}
            {q && !found.length ? <Muted>{tsv.noMatch(q)}</Muted> : null}
          </View>
        ) : null}
        {!ready ? null : total === 0 ? (
          <Empty icon="cube-outline" title={thh.empty} action={editor ? <Button icon="add" label={thh.addTo(name)} onPress={add} /> : undefined} />
        ) : list ? (
          <StockList items={found} moves={stock.moves} sort={sort} hrefOf={(id) => sharedItemPath(host.id, id)} change={editor ? (id, delta) => void stock.change(id, delta) : undefined} />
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
                    <ItemCard
                      item={i}
                      shared={{
                        href: sharedItemPath(host.id, i.id),
                        moves: stock.moves,
                        count: editor ? (n) => n !== i.qty && void stock.change(i.id, Math.round((n - i.qty) * 1000) / 1000, { reason: 'correct' }) : undefined,
                        change: editor ? (delta, boxes) => void stock.change(i.id, delta, boxes ? { boxes } : undefined) : undefined,
                        send: g.key === 'due' && editor && stock.listFor(i) ? <SendToHost stock={stock} item={i} /> : undefined,
                      }}
                    />
                  </View>
                ))}
              </View>
            </View>
          ))
        )}
      </Screen>
      <ScanSheet open={scan} onClose={() => setScan(false)} target={{ kind: 'shared', owner: host.id, name, stock }} />
    </View>
  );
}
