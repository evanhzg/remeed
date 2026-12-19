import { type Href, router } from 'expo-router';
import { appointmentWhen } from '@/components/Reminders';
import { Body, Button, Card, Muted, Row } from '@/components/ui';
import { space } from '@/constants/theme';
import { resolve } from '@/lib/reminders';
import { useReminders } from '@/lib/remindersStore';
import { visitToday } from '@/lib/visits';
import { useVisits, visitId } from '@/lib/visitsStore';
import { tvi } from '@/lib/visitText';

/** Today: an appointment to get ready for, or one that just took place and has no note yet. */
export function VisitCard() {
  const reminders = useReminders((s) => s.reminders);
  const visits = useVisits((s) => s.visits) ?? [];
  const now = Date.now();
  const it = visitToday(reminders, visits, now);
  if (!it) return null;
  const { reminder, visit, state } = it;
  const open = () => router.push(`/visit?id=${reminder.id}` as Href);
  return (
    <Card testID="visit-card" style={{ gap: space.sm }}>
      <Body>{state === 'soon' ? tvi.soon(reminder.title, appointmentWhen(resolve(reminder, { now }))) : tvi.how(reminder.title)}</Body>
      {state === 'soon' ? <Muted>{tvi.ready(visit.ask.length)}</Muted> : null}
      <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
        <Button compact variant="soft" icon="create-outline" label={state === 'soon' ? tvi.prepare : tvi.note} onPress={open} />
        {state === 'past' ? <Button compact variant="ghost" label={tvi.quiet} onPress={() => useVisits.getState().save({ ...visit, id: visit.id || visitId(), quiet: true })} /> : null}
      </Row>
    </Card>
  );
}
