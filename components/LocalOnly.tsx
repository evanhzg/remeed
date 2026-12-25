import { type Href, router } from 'expo-router';
import { View } from 'react-native';
import { Button, Icon, Muted, Row, usePalette } from '@/components/ui';
import { space } from '@/constants/theme';
import { useSignedIn } from '@/lib/account';
import { tmenu } from '@/lib/i18n';

/**
 * Without an account, what is noted stays on this phone: said where it is noted. `link`: with the way in,
 * left out of a form, which leaving would empty.
 */
export function LocalOnly({ link }: { link?: boolean }) {
  const c = usePalette();
  if (useSignedIn()) return null;
  return (
    <View testID="local-only" style={{ gap: space.xs }}>
      <Row style={{ gap: space.sm }}>
        <Icon name="phone-portrait-outline" size={16} color={c.muted} />
        <Muted style={{ flex: 1, fontSize: 13 }}>{tmenu.localOnly}</Muted>
      </Row>
      {link ? <Button compact variant="ghost" icon="log-in-outline" label={tmenu.signIn} onPress={() => router.push('/settings/account' as Href)} style={{ alignSelf: 'flex-start' }} /> : null}
    </View>
  );
}
