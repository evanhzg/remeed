import { type Href, router } from 'expo-router';
import { Body, Button, Card, Row } from '@/components/ui';
import { space } from '@/constants/theme';
import { useReminders } from '@/lib/remindersStore';
import { visitToday } from '@/lib/visits';
import { useVisits, visitId } from '@/lib/visitsStore';
import { tvi } from '@/lib/visitText';

/** Today: an appointment that just took place and has no note yet. The one to get ready for is a pin (components/TodayPins.tsx). */
export function VisitCard() {
  const reminders = useReminders((s) => s.reminders);
  const visits = useVisits((s) => s.visits) ?? [];
  const now = Date.now();
  const it = visitToday(reminders, visits, now);
  if (it?.state !== 'past') return null;
  const { reminder, visit } = it;
  const open = () => router.push(`/visit?id=${reminder.id}` as Href);
  return (
    <Card testID="visit-card" style={{ gap: space.sm }}>
      <Body>{tvi.how(reminder.title)}</Body>
      <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
        <Button compact variant="soft" icon="create-outline" label={tvi.note} onPress={open} />
        <Button compact variant="ghost" label={tvi.quiet} onPress={() => useVisits.getState().save({ ...visit, id: visit.id || visitId(), quiet: true })} />
      </Row>
    </Card>
  );
}
