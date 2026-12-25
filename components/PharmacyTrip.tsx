import { type Href, router } from 'expo-router';
import { View } from 'react-native';
import { Body, Button, Card, Eyebrow, Mono, Muted, Row, usePalette } from '@/components/ui';
import { space } from '@/constants/theme';
import { addDays, type Reminder } from '@/lib/reminders';
import { TRIP_PRESET, tripItems } from '@/lib/consume';
import { useDiabetes } from '@/lib/diabetesStore';
import { tcs, tName } from '@/lib/i18n';
import { pendingFor } from '@/lib/lists';
import { useLists } from '@/lib/listsStore';
import { useReminders } from '@/lib/remindersStore';
import { dayOf } from '@/lib/itemTypes';
import { endsSoon, planTrip, tripShown, validUntil } from '@/lib/prescriptions';
import { useRx } from '@/lib/rxStore';
import { trx } from '@/lib/rxText';
import { useStore } from '@/lib/store';

/** Today: what to buy at the pharmacy, one card, with "add all to the list" and "plan it". */
export function PharmacyTrip() {
  const c = usePalette();
  const items = useStore((s) => s.items);
  const entries = useDiabetes((s) => s.entries);
  const moves = useStore((s) => s.moves);
  const lists = useLists((s) => s.lists);
  const rows = useLists((s) => s.entries);
  const planned = useReminders((s) => s.reminders.some((r) => r.preset === TRIP_PRESET && r.enabled));
  const list = useRx((s) => s.list);
  const now = Date.now();
  const today = dayOf(now);
  const lines = tripItems(items, entries, moves, now);
  // The next pick-ups, shown from a week before the trip.
  const next = planTrip(list ?? [], items, entries, moves, now);
  const trip = next && tripShown(next, now) ? next : null;
  // Prescriptions about to stop being valid, whether or not a pick-up is close.
  const ending = (list ?? []).filter((rx) => endsSoon(rx, today));
  if (lines.length === 0 && !trip && !ending.length) return null;
  const ids = lists.filter((l) => l.kind === 'pharmacy').map((l) => l.id);
  const missing = lines.filter((l) => !pendingFor(rows, ids, l.item.id));

  const addAll = () => {
    for (const l of missing) useLists.getState().addStockItem(l.item.id, tName(l.item.name));
  };
  const plan = () => {
    const listId = useLists.getState().listIdOf('pharmacy');
    const id = useReminders.getState().add({
      kind: 'custom',
      title: tcs.tripTitle,
      enabled: true,
      preset: TRIP_PRESET,
      nextDue: trip && trip.day > today ? trip.day : addDays(Date.now(), 1),
      link: `/lists/${listId}`,
    } satisfies Omit<Reminder, 'id'>);
    router.push(`/reminder?id=${id}` as Href);
  };
  return (
    <View style={{ gap: space.sm }}>
      <Eyebrow>{tcs.trip}</Eyebrow>
      <Card testID="pharmacy-trip" style={{ gap: space.sm }}>
        {trip ? <Muted>{trip.day === today ? trx.today : trx.from(trip.day)}</Muted> : null}
        {trip?.fills.map(({ rx }) => (
          <Row key={rx.id} style={{ justifyContent: 'space-between' }}>
            <Body numberOfLines={1} style={{ flex: 1 }}>
              {rx.name}
            </Body>
            <Mono style={{ color: c.muted, fontSize: 13 }}>{trx.fill(rx.done + 1, rx.fills)}</Mono>
          </Row>
        ))}
        {ending.map((rx) => (
          <Muted key={rx.id}>{`${rx.name} : ${trx.endsSoon(validUntil(rx))}`}</Muted>
        ))}
        {lines.map((l) => (
          <Row key={l.item.id} style={{ justifyContent: 'space-between' }}>
            <Body numberOfLines={1} style={{ flex: 1 }}>
              {tName(l.item.name)}
            </Body>
            <Mono style={{ color: c.muted, fontSize: 13 }}>{l.why === 'rx' ? tcs.tripRx : tcs.tripLow}</Mono>
          </Row>
        ))}
        <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
          {trip || ending.length ? <Button compact variant="soft" icon="document-text-outline" label={trx.title} onPress={() => router.push('/prescriptions' as Href)} /> : null}
          {lines.length === 0 ? null : missing.length > 0 ? (
            <Button compact variant="soft" icon="add" label={tcs.addAll} onPress={addAll} />
          ) : (
            <Button compact variant="soft" icon="list-outline" label={tcs.openList} onPress={() => router.push(`/lists/${useLists.getState().listIdOf('pharmacy')}` as Href)} />
          )}
          {planned ? <Mono style={{ color: c.muted, alignSelf: 'center' }}>{tcs.planned}</Mono> : <Button compact variant="outline" icon="calendar-outline" label={tcs.plan} onPress={plan} />}
        </Row>
      </Card>
    </View>
  );
}
