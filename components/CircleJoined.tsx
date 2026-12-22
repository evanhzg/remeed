import { type Href, router } from 'expo-router';
import { View } from 'react-native';
import { Body, Button, Muted } from '@/components/ui';
import { space } from '@/constants/theme';
import type { Person } from '@/lib/circleApi';
import { tcw } from '@/lib/circleWelcomeText';
import { tcircle } from '@/lib/i18n';
import { useReminders } from '@/lib/remindersStore';

/** "New" for this long after they accepted. */
const RECENT_MS = 14 * 86_400_000;

/** Someone just joined: says so, and offers to have them told of a reminder left undone, until one does. */
export function CircleJoined({ person }: { person: Person }) {
  const told = useReminders((s) => s.reminders.some((r) => r.alert?.includes(person.member_id)));
  if (!person.created_at || Date.now() - Date.parse(person.created_at) > RECENT_MS) return null;
  const name = person.name || tcircle.someone;
  const canTell = person.scopes.includes('reminders') || person.scopes.includes('diabetes');
  return (
    <View testID="circle-joined" style={{ gap: space.sm }}>
      <Body>{tcw.joined(name)}</Body>
      {canTell && !told ? (
        <>
          <Button variant="soft" icon="notifications-outline" label={tcw.tell(name)} onPress={() => router.push('/plan?tab=reminders' as Href)} />
          <Muted style={{ fontSize: 13 }}>{tcw.tellHow}</Muted>
        </>
      ) : null}
    </View>
  );
}
