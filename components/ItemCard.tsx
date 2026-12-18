import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import { BoxRestock } from '@/components/BoxRestock';
import { fmtDateTime, posologyText } from '@/components/ItemDetails';
import { ListSendButton } from '@/components/ListSendButton';
import { Body, Button, Card, Icon, Mono, Muted, Pill, Ring, Row, Stepper, usePalette } from '@/components/ui';
import { radius, space } from '@/constants/theme';
import { useDiabetes } from '@/lib/diabetesStore';
import { t, tit, tName } from '@/lib/i18n';
import { nextSite, openExpiry, resolveItem, rxState, sitesFor, typeOf } from '@/lib/itemTypes';
import { daysUntil, fill, type Item, type Level, status } from '@/lib/predict';
import { useStore } from '@/lib/store';

export function statusLabel(item: Item, now = Date.now()): string {
  const s = status(item, now);
  if (s.reason === 'change' && s.nextChangeAt) return t.changeIn(daysUntil(s.nextChangeAt, now));
  if (s.reason === 'expiry' && item.expiresAt) return t.expiresIn(daysUntil(item.expiresAt, now));
  if (s.reason === 'low') return s.level === 'now' ? t.daysLeft(0) : t.low;
  if (s.daysLeft !== null) return t.daysLeft(Math.floor(s.daysLeft));
  if (s.nextChangeAt) return t.changeIn(daysUntil(s.nextChangeAt, now));
  return `${item.qty} ${item.unit}`;
}

const RANK: Record<Level, number> = { ok: 0, soon: 1, now: 2 };

/** The most useful line for each kind of item. */
export function cardInfo(raw: Item, entries: Parameters<typeof resolveItem>[1], now = Date.now()): { pill: string; level: Level; sub: string | null } {
  const item = resolveItem(raw, entries, now);
  const s = status(item, now);
  const type = typeOf(raw);
  const d = raw.details ?? {};
  let pill = statusLabel(item, now);
  let level = s.level;
  let sub: string | null = raw.changeEveryDays ? `↻ ${raw.changeEveryDays}${t.dayShort}` : null;
  if ((type === 'sensor' || type === 'pumpSite') && s.nextChangeAt) {
    sub = tit.cardChange(fmtShort(s.nextChangeAt));
  } else if (type === 'insulin') {
    const open = openExpiry(d);
    sub = open !== null ? tit.discardIn(daysUntil(open, now)) : null;
  } else if (type === 'medication') {
    const parts = [posologyText(d)];
    const rx = rxState(d, now);
    if (rx) {
      parts.push(tit.rxShort(rx.daysLeft));
      if (RANK[rx.level] > RANK[level]) {
        level = rx.level;
        pill = tit.rxIn(rx.daysLeft);
      }
    }
    sub = parts.filter(Boolean).join(' · ') || null;
  }
  // Below the minimum kept in stock: the pill says it's low, the line how long it lasts.
  if (s.reason === 'low' && s.level === 'soon' && s.daysLeft !== null) sub = [t.daysLeft(Math.floor(s.daysLeft)), sub].filter(Boolean).join(' · ');
  return { pill, level, sub };
}

const fmtShort = (ts: number) => fmtDateTime(ts);

/**
 * One stock item, always in the same order: what it is and how long it lasts,
 * then how many are left with what
 * changes that (a box bought, one opened), then the shopping list.
 */
export function ItemCard({ item }: { item: Item }) {
  const c = usePalette();
  const bump = useStore((st) => st.bump);
  const markChanged = useStore((st) => st.markChanged);
  const entries = useDiabetes((st) => st.entries);
  const info = cardInfo(item, entries);
  const type = typeOf(item);
  const boxed = !!item.box?.size;
  const replace =
    item.changeEveryDays || type === 'insulin' ? (
      <Button
        compact
        variant="soft"
        icon="refresh"
        label={type === 'insulin' ? tit.openOne : t.changed}
        style={boxed && { flexGrow: 1 }}
        // A sensor or site is assumed to go where the rotation suggested; fix it on the item screen.
        onPress={() => markChanged(item.id, { site: nextSite(item.details?.sites, sitesFor(type)) })}
      />
    ) : null;
  // Beside the quantity: the one thing that changes it most. Below: the rest, then shopping.
  const below = boxed ? replace : null;
  return (
    <Card testID="item-card" style={{ padding: 0 }}>
      <Pressable
        accessibilityRole="link"
        onPress={() => router.push(`/item/${item.id}`)}
        style={({ pressed }) => [st.top, { backgroundColor: pressed ? c.bgSubtle : 'transparent' }]}>
        <Ring value={fill(resolveItem(item, entries))} level={info.level} icon={item.icon} />
        <View style={{ flex: 1, gap: 4 }}>
          <Body style={{ fontSize: 17 }} numberOfLines={2}>
            {tName(item.name)}
          </Body>
          {item.brand || item.variant ? (
            <Muted numberOfLines={1} style={{ fontSize: 13 }}>
              {[item.brand, item.variant].filter(Boolean).join(' · ')}
            </Muted>
          ) : null}
          <Pill text={info.pill} level={info.level} />
          {info.sub ? <Mono numberOfLines={1} style={{ color: c.muted, fontSize: 12 }}>{info.sub}</Mono> : null}
        </View>
        <Icon name="chevron-forward" size={18} color={c.muted} />
      </Pressable>
      <View style={[st.bottom, { borderTopColor: c.line }]}>
        <Row style={{ justifyContent: 'space-between', gap: space.sm }}>
          {item.box?.size ? <BoxRestock item={item} simple /> : (replace ?? <Muted>{tit.inStock}</Muted>)}
          <Stepper value={item.qty} unit={item.unit} onMinus={() => bump(item.id, -1)} onPlus={() => bump(item.id, 1)} />
        </Row>
        {below || info.level !== 'ok' ? (
          <Row testID="item-actions" style={{ gap: space.sm, flexWrap: 'wrap' }}>
            {below}
            {info.level !== 'ok' ? <ListSendButton item={item} short /> : null}
          </Row>
        ) : null}
      </View>
    </Card>
  );
}

const st = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg, paddingBottom: space.md, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg },
  bottom: { gap: space.sm, marginHorizontal: space.lg, paddingTop: space.md, paddingBottom: space.lg, borderTopWidth: 1 },
});
