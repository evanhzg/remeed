import { router } from 'expo-router';
import { Button, Empty, Screen } from '@/components/ui';
import { isFr } from '@/lib/i18n';

export default function NotFound() {
  return (
    <Screen>
      <Empty icon="help-circle-outline" scene="tablet" title={isFr ? 'Page introuvable' : 'Page not found'} action={<Button icon="home" label={isFr ? 'Retour à l’accueil' : 'Back to home'} onPress={() => router.replace('/')} />} />
    </Screen>
  );
}
