import { type Href, router } from 'expo-router';
import { View } from 'react-native';
import { useFirstOffer } from '@/components/LearnOffer';
import { ReminderList } from '@/components/Reminders';
import { Button, Eyebrow, Muted, Row } from '@/components/ui';
import { space } from '@/constants/theme';
import { t } from '@/lib/i18n';
import { isPouchReminder } from '@/lib/pouches';
import { CHECK_IN, needsAttention, type Resolved } from '@/lib/reminders';
import { tplan } from '@/lib/planText';
import { useResolvedReminders } from '@/lib/remindersStore';

/** How far ahead Today tells of an appointment. */
const COMING_DAYS = 14;

/** Appointments of the next two weeks that aren't already listed as due (those of today and tomorrow are). */
const comingVisits = (list: Resolved[]) =>
  list.filter((r) => r.kind === 'appointment' && !needsAttention(r) && (r.state === 'soon' || r.state === 'later') && (r.days ?? 0) <= COMING_DAYS).sort((a, b) => a.dueAt! - b.dueAt!);

/** Late and due-today reminders under the glucose panel; nothing when all is done. */
export function TodayReminders() {
  const all = useResolvedReminders();
  const list = all.filter((r) => needsAttention(r) && r.preset !== CHECK_IN && !isPouchReminder(r)); // each has its own card
  const asks = useFirstOffer(list);
  const coming = comingVisits(all);
  if (list.length === 0 && coming.length === 0) return null;
  return (
    <View style={{ gap: space.sm }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Eyebrow>{t.plan}</Eyebrow>
        <Button compact variant="ghost" icon="chevron-forward" accessibilityLabel={t.plan} onPress={() => router.navigate('/plan' as Href)} />
      </Row>
      {list.length > 0 ? <ReminderList list={list.slice(0, 4)} compact asks={asks} /> : null}
      {coming.length > 0 ? (
        <View testID="today-coming" style={{ gap: space.xs, marginTop: space.xs }}>
          <Muted style={{ fontSize: 13 }}>{tplan.soonAppointments}</Muted>
          <ReminderList list={coming.slice(0, 3)} compact />
        </View>
      ) : null}
    </View>
  );
}
