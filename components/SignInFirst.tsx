import { type Href, router } from 'expo-router';
import { Button, Muted } from '@/components/ui';
import { tmenu } from '@/lib/i18n';

/** What needs the account, and the way to it. */
export function SignInFirst({ text }: { text: string }) {
  return (
    <>
      <Muted>{text}</Muted>
      <Button compact variant="soft" icon="log-in-outline" label={tmenu.signIn} onPress={() => router.push('/settings/account' as Href)} style={{ alignSelf: 'flex-start' }} />
    </>
  );
}
