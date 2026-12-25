import { type Href, router } from 'expo-router';
import { View } from 'react-native';
import { Body, Button, Card, Eyebrow, Muted } from '@/components/ui';
import { space } from '@/constants/theme';
import { dayOf } from '@/lib/itemTypes';
import { endsOn, endsSoon, lapsed, nextFill, validUntil } from '@/lib/prescriptions';
import { useRx } from '@/lib/rxStore';
import { trx, validity } from '@/lib/rxText';

/** On a pharmacy item: the prescriptions that cover it and their next pick-up, or the way to add one. */
export function ItemRx({ itemId }: { itemId: string }) {
  const mine = useRx((s) => s.list)?.filter((r) => r.items.includes(itemId)) ?? [];
  const today = dayOf(Date.now());
  if (!mine.length) return <Button compact variant="soft" icon="receipt-outline" label={trx.addFor} onPress={() => router.push(`/prescription?item=${itemId}` as Href)} />;
  return (
    <Card testID="item-rx" style={{ gap: space.sm }}>
      <Eyebrow>{trx.onItem}</Eyebrow>
      {mine.map((rx) => {
        const due = nextFill(rx, today);
        return (
          <View key={rx.id} style={{ gap: 4 }}>
            <Body>{rx.by ? `${rx.name} · ${rx.by}` : rx.name}</Body>
            {due ? <Muted>{`${trx.fill(rx.done + 1, rx.fills)} · ${due <= today ? trx.today : trx.from(due)}`}</Muted> : null}
            <Muted>{lapsed(rx, today) ? trx.lapsed(validUntil(rx)) : due ? validity(endsOn(rx, today), validUntil(rx), endsSoon(rx, today)) : trx.over}</Muted>
          </View>
        );
      })}
      <Button compact variant="soft" icon="receipt-outline" label={trx.open} onPress={() => router.push('/prescriptions' as Href)} />
    </Card>
  );
}
