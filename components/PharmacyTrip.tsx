import { type Href, router } from 'expo-router';
import { View } from 'react-native';
import { Body, Button, Card, Eyebrow, Mono, Row, usePalette } from '@/components/ui';
import { space } from '@/constants/theme';
import { addDays, type Reminder } from '@/lib/reminders';
import { TRIP_PRESET, tripItems } from '@/lib/consume';
import { useDiabetes } from '@/lib/diabetesStore';
import { tcs, tName } from '@/lib/i18n';
import { pendingFor } from '@/lib/lists';
import { useLists } from '@/lib/listsStore';
import { useReminders } from '@/lib/remindersStore';
import { useStore } from '@/lib/store';

/** Today: what to buy at the pharmacy, one card, with "add all to the list" and "plan it". */
export function PharmacyTrip() {
  const c = usePalette();
  const items = useStore((s) => s.items);
  const entries = useDiabetes((s) => s.entries);
  const lists = useLists((s) => s.lists);
  const rows = useLists((s) => s.entries);
  const planned = useReminders((s) => s.reminders.some((r) => r.preset === TRIP_PRESET && r.enabled));
  const lines = tripItems(items, entries, Date.now());
  if (lines.length === 0) return null;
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
      nextDue: addDays(Date.now(), 1),
      link: `/lists/${listId}`,
    } satisfies Omit<Reminder, 'id'>);
    router.push(`/reminder?id=${id}` as Href);
  };
  return (
    <View style={{ gap: space.sm }}>
      <Eyebrow>{tcs.trip}</Eyebrow>
      <Card testID="pharmacy-trip" style={{ gap: space.sm }}>
        {lines.map((l) => (
          <Row key={l.item.id} style={{ justifyContent: 'space-between' }}>
            <Body numberOfLines={1} style={{ flex: 1 }}>
              {tName(l.item.name)}
            </Body>
            <Mono style={{ color: c.muted, fontSize: 12 }}>{l.why === 'rx' ? tcs.tripRx : tcs.tripLow}</Mono>
          </Row>
        ))}
        <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
          {missing.length > 0 ? (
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
