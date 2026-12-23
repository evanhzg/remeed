import { type Href, router } from 'expo-router';
import { Pressable, View } from 'react-native';
import { ItemIcon } from '@/components/ItemIcon';
import { Body, Button, Card, Empty, Icon, Muted, Pill, Row, useIsDesktop, usePalette } from '@/components/ui';
import { font, radius, size, space } from '@/constants/theme';
import { tName } from '@/lib/i18n';
import { atHome, type LineView, linesOf, MAX_POUCHES, type Pouch, POUCH_ICON } from '@/lib/pouches';
import { usePouches, useShownPouches } from '@/lib/pouchesStore';
import { tpo } from '@/lib/pouchesText';
import type { Item } from '@/lib/predict';
import { useToast } from '@/lib/toast';

export const openPouch = (id: string) => router.push(`/pouch/${encodeURIComponent(id)}` as Href);
const openAll = () => router.push('/stock?tab=pouches' as Href);

/** What a line is called: its item's name now, else the one kept with it. */
export const lineName = (r: LineView) => tName(r.item?.name ?? r.line.name);

/** Puts these lines back (all by default) and says what is still missing, with a way back. `name`: what was filled. */
export function putBackNow(id: string, name: string, keys?: string[]) {
  const done = usePouches.getState().putBack(id, keys);
  if (done) useToast.getState().show({ text: done.short.length ? tpo.shortToast(done.short) : tpo.putToast(name), action: tpo.undo, onUndo: done.undo });
}

/** How many lines have something to put back, in all the pouches: the count beside the tab's name. */
export function useToPutBack(): number {
  const all = useShownPouches();
  return all ? all.pouches.reduce((n, p) => n + linesOf(all.pouches, all.items, p.id).filter((r) => r.missing > 0).length, 0) : 0;
}

/** The Stock page's second tab: each pouch, complete or not. */
export function PouchesTab() {
  const desk = useIsDesktop();
  const all = useShownPouches();
  if (!all) return null;
  const { pouches, items } = all;
  const create = () => router.push('/pouch/new' as Href);
  if (!pouches.length) return <Empty icon="briefcase-outline" title={tpo.empty} hint={tpo.emptyHint} action={<Button icon="add" label={tpo.first} onPress={create} />} />;
  return (
    <>
      <View style={{ gap: space.sm, ...(desk ? { flexDirection: 'row', flexWrap: 'wrap' } : {}) }}>
        {pouches.map((p) => (
          <View key={p.id} style={desk ? { width: '49.5%' } : undefined}>
            <PouchCard pouch={p} rows={linesOf(pouches, items, p.id)} />
          </View>
        ))}
      </View>
      {pouches.length < MAX_POUCHES ? <Button compact variant="soft" icon="add" label={tpo.add} onPress={create} style={{ alignSelf: 'flex-start' }} /> : null}
    </>
  );
}

function PouchCard({ pouch, rows }: { pouch: Pouch; rows: LineView[] }) {
  const c = usePalette();
  const missing = rows.filter((r) => r.missing > 0);
  return (
    <Card testID="pouch-card" style={{ padding: 0 }}>
      <Pressable
        accessibilityRole="link"
        onPress={() => openPouch(pouch.id)}
        style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg, borderRadius: radius.lg, backgroundColor: pressed ? c.bgSubtle : 'transparent' })}>
        <View style={{ width: 48, height: 48, borderRadius: radius.pill, backgroundColor: c.bgMuted, alignItems: 'center', justifyContent: 'center' }}>
          <ItemIcon name={pouch.icon ?? POUCH_ICON} size={24} />
        </View>
        <View style={{ flex: 1, gap: 4 }}>
          <Body numberOfLines={2} style={{ fontSize: 17 }}>{pouch.name}</Body>
          <Pill text={missing.length ? tpo.toPut(missing.length) : tpo.full} level={missing.length ? 'soon' : 'ok'} />
          {missing.length ? <Muted numberOfLines={2} style={{ fontSize: 13 }}>{tpo.names(missing.map((r) => ({ name: lineName(r), n: r.missing })))}</Muted> : null}
        </View>
        <Icon name="chevron-forward" size={18} color={c.muted} />
      </Pressable>
      {missing.some((r) => r.can > 0) ? (
        <Button compact variant="soft" icon="checkmark-done" label={tpo.putAll} accessibilityLabel={tpo.putAllOf(pouch.name)} onPress={() => putBackNow(pouch.id, pouch.name)} style={{ marginHorizontal: space.lg, marginBottom: space.lg }} />
      ) : null}
    </Card>
  );
}

/** Today: one line, only when something is to put back. Several pouches: all of them, a tap away. */
export function PouchToday() {
  const c = usePalette();
  const all = useShownPouches();
  if (!all) return null;
  const waiting = all.pouches.map((p) => ({ p, n: linesOf(all.pouches, all.items, p.id).filter((r) => r.missing > 0).length })).filter((x) => x.n > 0);
  if (!waiting.length) return null;
  const [{ p, n }] = waiting;
  const one = waiting.length === 1;
  return (
    <Pressable accessibilityRole="link" onPress={() => (one ? openPouch(p.id) : openAll())}>
      <Card testID="pouch-today" style={{ paddingVertical: space.sm }}>
        <Row style={{ gap: space.md, minHeight: size.tap - 16 }}>
          <ItemIcon name={one ? (p.icon ?? POUCH_ICON) : POUCH_ICON} size={20} color={c.accentText} />
          <Body numberOfLines={2} style={{ flex: 1 }}>{one ? tpo.today(p.name, n) : tpo.todayMany(waiting.length, waiting.reduce((a, x) => a + x.n, 0))}</Body>
          <Icon name="chevron-forward" size={18} color={c.muted} />
        </Row>
      </Card>
    </Pressable>
  );
}

/** On an item's page: how many are in which pouch, and how many are at home. Nothing when it is in none. */
export function ItemPouches({ item }: { item: Item }) {
  const c = usePalette();
  const all = useShownPouches();
  const mine = (all?.pouches ?? []).flatMap((p) => p.lines.filter((l) => l.itemId === item.id).map((l) => ({ id: p.id, name: p.name, n: l.have })));
  if (!all || !mine.length) return null;
  return (
    <Pressable
      testID="item-pouches"
      accessibilityRole="link"
      onPress={() => (mine.length === 1 ? openPouch(mine[0].id) : openAll())}
      style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: size.tap }}>
      <ItemIcon name={POUCH_ICON} size={18} color={c.muted} />
      <Muted style={{ flex: 1, fontFamily: font.text }}>{tpo.itemLine(mine, atHome(all.pouches, all.items, item.id))}</Muted>
      <Icon name="chevron-forward" size={16} color={c.muted} />
    </Pressable>
  );
}
