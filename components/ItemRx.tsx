import { type Href, router } from 'expo-router';
import { Body, Button, Card, Eyebrow, Muted } from '@/components/ui';
import { space } from '@/constants/theme';
import { dayOf } from '@/lib/itemTypes';
import { lapsed, nextFill, validUntil } from '@/lib/prescriptions';
import { useRx } from '@/lib/rxStore';
import { trx } from '@/lib/rxText';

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
          <Card key={rx.id} style={{ gap: 4, padding: 0, borderWidth: 0 }}>
            <Body>{rx.name}</Body>
            {due ? <Muted>{`${trx.fill(rx.done + 1, rx.fills)} · ${due <= today ? trx.today : trx.from(due)}`}</Muted> : null}
            <Muted>{lapsed(rx, today) ? trx.lapsed(validUntil(rx)) : due ? trx.validUntil(validUntil(rx)) : trx.over}</Muted>
          </Card>
        );
      })}
      <Button compact variant="soft" icon="receipt-outline" label={trx.open} onPress={() => router.push('/prescriptions' as Href)} />
    </Card>
  );
}
