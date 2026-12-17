import { router } from 'expo-router';
import { Pressable, View } from 'react-native';
import { BoxRestock } from '@/components/BoxRestock';
import { fmtDateTime, posologyText } from '@/components/ItemDetails';
import { ListSendButton } from '@/components/ListSendButton';
import { Body, Button, Card, Mono, Pill, Ring, Row, Stepper, usePalette, type IconName } from '@/components/ui';
import { space } from '@/constants/theme';
import { useDiabetes } from '@/lib/diabetesStore';
import { t, tit, tName } from '@/lib/i18n';
import { nextSite, openExpiry, resolveItem, rxState, sitesFor, typeOf } from '@/lib/itemTypes';
import { daysUntil, fill, type Item, type Level, status } from '@/lib/predict';
import { useStore } from '@/lib/store';

export function statusLabel(item: Item, now = Date.now()): string {
  const s = status(item, now);
  if (s.reason === 'change' && s.nextChangeAt) return t.changeIn(daysUntil(s.nextChangeAt, now));
  if (s.reason === 'expiry' && item.expiresAt) return t.expiresIn(daysUntil(item.expiresAt, now));
  if (s.reason === 'low' && s.daysLeft === null) return t.low;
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
  return { pill, level, sub };
}

const fmtShort = (ts: number) => fmtDateTime(ts);

export function ItemCard({ item }: { item: Item }) {
  const c = usePalette();
  const bump = useStore((st) => st.bump);
  const markChanged = useStore((st) => st.markChanged);
  const entries = useDiabetes((st) => st.entries);
  const s = status(item);
  const info = cardInfo(item, entries);
  const type = typeOf(item);
  const replaceable = !!item.changeEveryDays || type === 'insulin';
  return (
    <Card testID="item-card" style={{ paddingVertical: space.md }}>
      <Row style={{ flexWrap: 'wrap' }}>
        <Pressable
          accessibilityRole="link"
          onPress={() => router.push(`/item/${item.id}`)}
          style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, flex: 1, minWidth: 180 }}>
          <Ring value={fill(resolveItem(item, entries))} level={info.level} icon={item.icon as IconName} />
          <View style={{ flex: 1, gap: 4 }}>
            <Body style={{ fontSize: 17 }} numberOfLines={1}>
              {tName(item.name)}
            </Body>
            <Row style={{ gap: space.sm, flexWrap: 'wrap' }}>
              <Pill text={info.pill} level={info.level} />
              {info.sub ? <Mono numberOfLines={1} style={{ color: c.muted, fontSize: 12, flexShrink: 1, minWidth: 0 }}>{info.sub}</Mono> : null}
            </Row>
          </View>
        </Pressable>
        {/* Wraps: a long action label and the stepper don't fit side by side on a phone. */}
        <Row style={{ gap: space.sm, marginLeft: 'auto', flexShrink: 1, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
          {info.level !== 'ok' && <ListSendButton item={item} />}
          {replaceable ? (
            <Button
              compact
              variant="soft"
              icon="refresh"
              label={type === 'insulin' ? tit.openNew : t.changed}
              // A sensor or site is assumed to go where the rotation suggested; fix it on the item screen.
              onPress={() => markChanged(item.id, { site: nextSite(item.details?.sites, sitesFor(type)) })}
            />
          ) : null}
          <Stepper value={item.qty} unit={item.unit} onMinus={() => bump(item.id, -1)} onPlus={() => bump(item.id, 1)} />
          <BoxRestock item={item} />
        </Row>
      </Row>
    </Card>
  );
}
