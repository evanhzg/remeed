import { type Href, router } from 'expo-router';
import { Button, Card, H2, Muted } from '@/components/ui';
import { space } from '@/constants/theme';
import { twr } from '@/lib/wrappedText';

/** From the week page and Réglages → Mes données: every month and year, at any time. */
export function WrappedLink() {
  return (
    <Card testID="wrapped-link" style={{ gap: space.sm }}>
      <H2>{twr.listTitle}</H2>
      <Muted>{twr.listHint}</Muted>
      <Button compact variant="soft" icon="sparkles-outline" label={twr.listOpen} onPress={() => router.push('/wrapped' as Href)} style={{ alignSelf: 'flex-start' }} />
    </Card>
  );
}
