import { router } from 'expo-router';
import { Button, Empty, Screen } from '@/components/ui';

export default function NotFound() {
  return (
    <Screen>
      <Empty icon="help-circle-outline" scene="tablet" title="404" action={<Button icon="home" onPress={() => router.replace('/')} />} />
    </Screen>
  );
}
