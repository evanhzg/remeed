import { type Href, router } from 'expo-router';
import { useMemo } from 'react';
import { Pressable } from 'react-native';
import { Body, Card, Icon, Muted, Row, usePalette } from '@/components/ui';
import { space } from '@/constants/theme';
import { useDiabetes } from '@/lib/diabetesStore';
import { dayOf } from '@/lib/itemTypes';
import { currentTrip, packing, tripDays } from '@/lib/modes';
import { useModes } from '@/lib/modesStore';
import { tmo } from '@/lib/modesText';
import { useStore } from '@/lib/store';

/** Today: a sick day under way, or a trip within two weeks and what it still needs. */
export function ModesCard() {
  const c = usePalette();
  const today = dayOf(Date.now());
  const sick = useModes((s) => s.modes?.sick);
  const trip = useModes((s) => currentTrip(s.modes?.trips ?? [], today));
  const items = useStore((s) => s.items);
  const entries = useDiabetes((s) => s.entries);
  const until = trip ? Math.round((Date.parse(`${trip.from}T12:00:00Z`) - Date.parse(`${today}T12:00:00Z`)) / 86_400_000) : null;
  const missing = useMemo(() => (trip && until !== null && until <= 14 ? packing(items, entries, tripDays(trip), trip.margin, Date.now()).filter((r) => r.missing > 0).length : 0), [trip, until, items, entries]);
  const card = (testID: string, icon: 'thermometer-outline' | 'airplane-outline', title: string, hint: string, href: string) => (
    <Pressable accessibilityRole="link" accessibilityLabel={`${title}. ${hint}`} onPress={() => router.push(href as Href)}>
      <Card testID={testID} style={{ gap: space.xs }}>
        <Row style={{ gap: space.sm }}>
          <Icon name={icon} size={20} color={c.accentText} />
          <Body style={{ flex: 1 }}>{title}</Body>
        </Row>
        <Muted style={{ fontSize: 13 }}>{hint}</Muted>
      </Card>
    </Pressable>
  );
  return (
    <>
      {sick ? card('sick-card', 'thermometer-outline', tmo.cardTitle(sick.since), tmo.cardHint, '/sick') : null}
      {trip && until !== null && until <= 14 ? card('trip-card', 'airplane-outline', tmo.tripCard(until, trip.name), tmo.tripCardHint(missing), '/travel') : null}
    </>
  );
}
