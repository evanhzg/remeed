import { type Href, router } from 'expo-router';
import { Body, Button, Card, Eyebrow } from '@/components/ui';
import { space } from '@/constants/theme';
import { useHelping } from '@/lib/circleHome';
import { tcircle } from '@/lib/i18n';
import { tcw } from '@/lib/circleWelcomeText';

/** Aujourd'hui, for someone who only joined a circle: the way there. Nothing for anyone else. */
export function CircleToday() {
  const owners = useHelping();
  if (!owners.length) return null;
  return (
    <Card testID="circle-today" style={{ gap: space.sm }}>
      <Eyebrow>{tcw.homeTitle}</Eyebrow>
      <Body>{tcw.homeBody}</Body>
      {owners.map((o) => (
        <Button key={o.owner_id} icon="arrow-forward" label={tcw.homeOpen(o.name || tcircle.someone)} onPress={() => router.push(`/circle/${o.owner_id}` as Href)} />
      ))}
      <Button variant="ghost" icon="people-outline" label={tcw.circles} onPress={() => router.push('/circle' as Href)} />
    </Card>
  );
}
