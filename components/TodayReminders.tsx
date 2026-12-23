import { type Href, router } from 'expo-router';
import { View } from 'react-native';
import { useFirstOffer } from '@/components/LearnOffer';
import { ReminderRow } from '@/components/Reminders';
import { Button, Eyebrow, Row } from '@/components/ui';
import { space } from '@/constants/theme';
import { t } from '@/lib/i18n';
import { CHECK_IN, needsAttention } from '@/lib/reminders';
import { useResolvedReminders } from '@/lib/remindersStore';

/** Late and due-today reminders under the glucose panel; nothing when all is done. */
export function TodayReminders() {
  const list = useResolvedReminders().filter((r) => needsAttention(r) && r.preset !== CHECK_IN); // asked by its own card
  const asks = useFirstOffer(list);
  if (list.length === 0) return null;
  return (
    <View style={{ gap: space.sm }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Eyebrow>{t.plan}</Eyebrow>
        <Button compact variant="ghost" icon="chevron-forward" accessibilityLabel={t.plan} onPress={() => router.navigate('/plan' as Href)} />
      </Row>
      {list.slice(0, 4).map((r) => (
        <ReminderRow key={r.id} r={r} compact offer={r.id === asks} />
      ))}
    </View>
  );
}
