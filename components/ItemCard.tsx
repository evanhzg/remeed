import { router } from 'expo-router';
import { Pressable, View } from 'react-native';
import { Body, Button, Card, Mono, Pill, Ring, Row, Stepper, usePalette, type IconName } from '@/components/ui';
import { space } from '@/constants/theme';
import { t, tName } from '@/lib/i18n';
import { daysUntil, fill, type Item, status } from '@/lib/predict';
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

export function ItemCard({ item }: { item: Item }) {
  const c = usePalette();
  const bump = useStore((st) => st.bump);
  const markChanged = useStore((st) => st.markChanged);
  const s = status(item);
  return (
    <Card style={{ paddingVertical: space.md }}>
      <Row style={{ flexWrap: 'wrap' }}>
        <Pressable
          accessibilityRole="link"
          onPress={() => router.push(`/item/${item.id}`)}
          style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, flex: 1, minWidth: 180 }}>
          <Ring value={fill(item)} level={s.level} icon={item.icon as IconName} />
          <View style={{ flex: 1, gap: 4 }}>
            <Body style={{ fontSize: 17 }} numberOfLines={1}>
              {tName(item.name)}
            </Body>
            <Row style={{ gap: space.sm }}>
              <Pill text={statusLabel(item)} level={s.level} />
              {item.changeEveryDays ? <Mono numberOfLines={1} style={{ color: c.muted, fontSize: 12 }}>{`↻ ${item.changeEveryDays}${t.dayShort}`}</Mono> : null}
            </Row>
          </View>
        </Pressable>
        <Row style={{ gap: space.sm, marginLeft: 'auto' }}>
          {item.changeEveryDays ? (
            <Button compact variant="soft" icon="refresh" label={t.changed} onPress={() => markChanged(item.id)} />
          ) : null}
          <Stepper value={item.qty} unit={item.unit} onMinus={() => bump(item.id, -1)} onPlus={() => bump(item.id, 1)} />
        </Row>
      </Row>
    </Card>
  );
}
