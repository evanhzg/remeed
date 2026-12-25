import { router } from 'expo-router';
import { Pressable, View } from 'react-native';
import { Body, Card, Eyebrow, Muted, Pill, Row } from '@/components/ui';
import { size, space } from '@/constants/theme';
import { t, tit, tName, tup } from '@/lib/i18n';
import type { Item, Level, StockMove } from '@/lib/predict';
import { tes } from '@/lib/estimateText';
import type { Entry } from '@/lib/diabetes';
import { lowStock, OPEN_SOON_DAYS, openDue, rxDue } from '@/lib/upcoming';

export type UpcomingLine = { key: string; item: Item; text: string; level: Level };

/** `listed` are the items Today already shows as cards: their low stock isn't repeated here. */
export function upcomingLines(items: Item[], entries: Entry[], moves: StockMove[], listed: Set<string>, now = Date.now()): UpcomingLine[] {
  const out: UpcomingLine[] = [];
  for (const item of items) {
    const low = listed.has(item.id) ? null : lowStock(item, entries, moves, now);
    if (low) {
      const text = low.daysLeft === null || item.qty <= 0 ? t.low : tes.days(Math.floor(low.daysLeft));
      out.push({ key: `${item.id}:low`, item, text, level: low.qty <= 0 ? 'now' : 'soon' });
    }
    const rx = rxDue(item, now);
    if (rx) out.push({ key: `${item.id}:rx`, item, text: tit.rxIn(rx.daysLeft), level: rx.level });
    const open = openDue(item, now);
    if (open && open.daysLeft <= OPEN_SOON_DAYS) {
      out.push({ key: `${item.id}:open`, item, text: tit.discardIn(open.daysLeft), level: open.daysLeft <= 0 ? 'now' : 'soon' });
    }
  }
  return out;
}

export function Upcoming({ lines }: { lines: UpcomingLine[] }) {
  if (lines.length === 0) return null;
  return (
    <View style={{ gap: space.sm }}>
      <Eyebrow>{tup.title}</Eyebrow>
      <Card style={{ paddingVertical: space.xs }}>
        {lines.map((l) => (
          <Pressable key={l.key} accessibilityRole="link" onPress={() => router.push(`/item/${l.item.id}`)} style={{ minHeight: size.tap, justifyContent: 'center', paddingVertical: space.xs }}>
            <Row style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: space.sm }}>
              <Body numberOfLines={1} style={{ flexShrink: 1 }}>
                {tName(l.item.name)}
              </Body>
              <Pill text={l.text} level={l.level} />
            </Row>
          </Pressable>
        ))}
      </Card>
      <Muted>{tit.disclaimer}</Muted>
    </View>
  );
}
