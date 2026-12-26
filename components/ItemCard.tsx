import { type Href, router } from 'expo-router';
import { NamePill } from '@/components/People';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { BoxRestock } from '@/components/BoxRestock';
import { fmtDateTime, posologyText } from '@/components/ItemDetails';
import { ListSendButton } from '@/components/ListSendButton';
import { Body, Button, Card, Icon, level, Mono, Muted, Pill, Ring, Row, Stepper, usePalette } from '@/components/ui';
import { NARROW_BREAKPOINT, radius, space } from '@/constants/theme';
import { useNarrow } from '@/lib/textScale';
import { useDiabetes } from '@/lib/diabetesStore';
import { thh } from '@/lib/householdText';
import { num, t, tit, tName, unitFor } from '@/lib/i18n';
import { nextSite, openExpiry, resolveItem, rxState, sitesFor, typeOf } from '@/lib/itemTypes';
import { longDay } from '@/lib/careFormat';
import { tscan } from '@/lib/scanText';
import { daysUntil, fill, type Item, type Level, type StockMove, status } from '@/lib/predict';
import { estimateLine, orderText, tes } from '@/lib/estimateText';
import { useStore } from '@/lib/store';
import { changeItem, recountStock, stepStock } from '@/lib/undo';

/** How long it lasts at its use per day: an estimate. Never "out" while some is left. */
function lasts(item: Item, daysLeft: number): string {
  if (daysLeft < 1 && item.qty > 0) return t.lessThanDay;
  // Counted as empty is no guess.
  if ((item.estimate?.stored ?? item.qty) <= 0) return t.daysLeft(0);
  return tes.days(Math.floor(daysLeft));
}

export function statusLabel(item: Item, now = Date.now()): string {
  const s = status(item, now);
  if (s.reason === 'change' && s.nextChangeAt) return t.changeIn(daysUntil(s.nextChangeAt, now));
  if (s.reason === 'expiry' && item.expiresAt) return t.expiresIn(daysUntil(item.expiresAt, now));
  if (s.reason === 'low') return s.level === 'now' ? t.daysLeft(0) : t.low;
  if (s.spareDays !== null) return tes.spares(Math.floor(s.spareDays));
  if (s.daysLeft !== null) return lasts(item, s.daysLeft);
  if (s.nextChangeAt) return t.changeIn(daysUntil(s.nextChangeAt, now));
  return `${num(item.qty)} ${unitFor(item.qty, item.unit)}`;
}

const RANK: Record<Level, number> = { ok: 0, soon: 1, now: 2 };

/** The most useful line for each kind of item. */
export function cardInfo(raw: Item, entries: Parameters<typeof resolveItem>[1], moves: StockMove[], now = Date.now()): { pill: string; level: Level; sub: string | null; estimate: string | null; expiry: string | null } {
  const item = resolveItem(raw, entries, moves, now);
  const s = status(item, now);
  const type = typeOf(raw);
  const d = raw.details ?? {};
  let pill = statusLabel(item, now);
  let level = s.level;
  let sub: string | null = raw.changeEveryDays ? t.everyN(raw.changeEveryDays) : null;
  if (type !== 'insulin' && type !== 'medication' && s.nextChangeAt) {
    sub = [tit.cardChange(fmtShort(s.nextChangeAt)), s.spareDays !== null && s.reorderAt !== null && item.qty > 0 ? orderText(s.reorderAt, now) : null].filter(Boolean).join(' · ');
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
  if (s.reason === 'low' && s.level === 'soon' && s.daysLeft !== null) sub = [s.spareDays !== null ? tes.spares(Math.floor(s.spareDays)) : lasts(item, s.daysLeft), sub].filter(Boolean).join(' · ');
  return { pill, level, sub, estimate: estimateLine(item, now), expiry: raw.expiresAt ? tscan.expiry(longDay(raw.expiresAt)) : null };
}

const fmtShort = (ts: number) => fmtDateTime(ts);

/** Where it opens, and what can be done from here; without `change`, it is only looked at. */
export type SharedCard = { href: string; moves: StockMove[]; change?: (delta: number, boxes?: number) => void; count?: (qty: number) => void; send?: ReactNode };
const NO_LOG: Parameters<typeof resolveItem>[1] = [];

/**
 * One stock item, always in the same order: what it is and how long it lasts,
 * then how many are left with what
 * changes that (a box bought, one opened), then the shopping list.
 * `slim`: nothing to do about it, so one line with its quantity; the rest is in its page.
 * `shared`: an item of someone else's stock (components/SharedStock.tsx).
 */
export function ItemCard({ item, shared, slim }: { item: Item; shared?: SharedCard; slim?: boolean }) {
  const c = usePalette();
  const log = useDiabetes((st) => st.entries);
  // My own doses say nothing about someone else's insulin.
  const entries = shared ? NO_LOG : log;
  const mine = useStore((st) => st.moves);
  const moves = shared?.moves ?? mine;
  const info = cardInfo(item, entries, moves);
  const seen = resolveItem(item, entries, moves, Date.now());
  const onSet = shared ? shared.count : (n: number) => recountStock(item.id, n);
  const type = typeOf(item);
  const boxed = !!item.box?.size;
  const narrow = useNarrow(NARROW_BREAKPOINT);
  const replace =
    !shared && (item.changeEveryDays || type === 'insulin') ? (
      <Button
        compact
        variant="soft"
        icon="refresh"
        label={type === 'insulin' ? tit.openOne : t.changed}
        accessibilityLabel={`${type === 'insulin' ? tit.openOne : t.changed} · ${tName(item.name)}`}
        style={boxed && { flexGrow: 1 }}
        // A sensor or site is assumed to go where the rotation suggested; fix it on the item screen.
        onPress={() => changeItem(item.id, { site: nextSite(item.details?.sites, sitesFor(type)) })}
      />
    ) : null;
  if (slim)
    return (
      <Card testID="item-card" style={{ padding: 0 }}>
        <View style={{ flexDirection: narrow ? 'column' : 'row', alignItems: narrow ? 'stretch' : 'center', paddingRight: space.md, paddingBottom: narrow ? space.md : 0 }}>
          <Pressable
            accessibilityRole="link"
            onPress={() => router.push(`/item/${item.id}` as Href)}
            style={({ pressed }) => [st.top, { flex: narrow ? undefined : 1, padding: space.md, paddingBottom: space.md, borderRadius: radius.lg, backgroundColor: pressed ? c.bgSubtle : 'transparent' }]}>
            <Ring value={fill(seen)} level={info.level} icon={item.icon} sizePx={44} />
            <View style={{ flex: 1, gap: 2 }}>
              <Row style={{ gap: space.xs }}>
                <Body style={{ fontSize: 16, flexShrink: 1 }}>
                  {tName(item.name)}
                </Body>
                {item.private ? <PrivateMark /> : null}
              </Row>
              {item.for ? <NamePill tag={item.for} /> : null}
              <Muted style={{ fontSize: 13, lineHeight: 18 }}>{[info.pill, info.expiry, info.estimate, info.sub ?? (item.brand || item.variant)].filter(Boolean).join(' · ')}</Muted>
            </View>
          </Pressable>
          <View style={narrow ? { alignSelf: 'flex-end' } : undefined}>
            <Stepper name={tName(item.name)} value={item.qty} unit={item.unit} onMinus={() => stepStock(item.id, -1)} onPlus={() => stepStock(item.id, 1)} onSet={onSet} lastCount={!!info.estimate} />
          </View>
        </View>
      </Card>
    );
  // Beside the quantity: the one thing that changes it most. Below: the rest, then shopping.
  const below = boxed ? replace : null;
  return (
    <Card testID="item-card" style={{ padding: 0 }}>
      <Pressable
        accessibilityRole="link"
        onPress={() => router.push((shared?.href ?? `/item/${item.id}`) as Href)}
        style={({ pressed }) => [st.top, { backgroundColor: pressed ? c.bgSubtle : 'transparent' }]}>
        <Ring value={fill(seen)} level={info.level} icon={item.icon} />
        <View style={{ flex: 1, gap: 4 }}>
          <Row style={{ gap: space.xs }}>
            <Body accessibilityRole="header" {...level(3)} style={{ fontSize: 17, flexShrink: 1 }}>
              {tName(item.name)}
            </Body>
            {item.private ? <PrivateMark /> : null}
          </Row>
          {item.for ? <NamePill tag={item.for} /> : null}
          {item.brand || item.variant ? (
            <Muted style={{ fontSize: 13 }}>
              {[item.brand, item.variant].filter(Boolean).join(' · ')}
            </Muted>
          ) : null}
          <Pill text={info.pill} level={info.level} />
          {info.sub ? <Mono style={{ color: c.muted, fontSize: 13 }}>{info.sub}</Mono> : null}
          {info.expiry ? <Mono testID="card-expiry" style={{ color: c.muted, fontSize: 13 }}>{info.expiry}</Mono> : null}
          {info.estimate ? <Mono testID="estimate" style={{ color: c.muted, fontSize: 13 }}>{info.estimate}</Mono> : null}
        </View>
        <Icon name="chevron-forward" size={18} color={c.muted} />
      </Pressable>
      <View style={[st.bottom, { borderTopColor: c.line }]}>
        <Row style={{ justifyContent: 'space-between', gap: space.sm, flexWrap: 'wrap' }}>
          {item.box?.size && (!shared || shared.change) ? <BoxRestock item={item} simple onAdd={shared?.change} /> : (replace ?? (info.estimate ? <View /> : <Muted>{tit.inStock}</Muted>))}
          {shared && !shared.change ? (
            <Mono style={{ fontSize: 17 }}>{`${num(item.qty)} ${unitFor(item.qty, item.unit)}`}</Mono>
          ) : (
            <Stepper name={tName(item.name)} value={item.qty} unit={item.unit} onMinus={() => (shared?.change ?? ((d) => stepStock(item.id, d)))(-1)} onPlus={() => (shared?.change ?? ((d) => stepStock(item.id, d)))(1)} onSet={onSet} lastCount={!!info.estimate} />
          )}
        </Row>
        {below || (info.estimate && !shared) || (shared ? shared.send : info.level !== 'ok') ? (
          <Row testID="item-actions" style={{ gap: space.sm, flexWrap: 'wrap' }}>
            {info.estimate && !shared ? <Button compact variant="soft" icon="create-outline" label={tes.recount} accessibilityLabel={`${tes.recount} · ${tName(item.name)}`} onPress={() => router.push(`/item/${item.id}?count=1` as Href)} /> : null}
            {below}
            {shared ? shared.send : info.level !== 'ok' ? <ListSendButton item={item} short /> : null}
          </Row>
        ) : null}
      </View>
    </Card>
  );
}

/** A small lock on what is kept from the circle. */
export function PrivateMark() {
  const c = usePalette();
  return (
    <View role="img" accessibilityLabel={thh.kept} testID="item-private">
      <Icon name="lock-closed-outline" size={15} color={c.muted} />
    </View>
  );
}

const st = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg, paddingBottom: space.md, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg },
  bottom: { gap: space.sm, marginHorizontal: space.lg, paddingTop: space.md, paddingBottom: space.lg, borderTopWidth: 1 },
});
