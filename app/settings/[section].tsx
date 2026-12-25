import { useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';
import { SettingsPanes } from '@/components/SettingsPanes';
import { SignInFirst } from '@/components/SignInFirst';
import { SECTION } from '@/components/SettingsSections';
import { goBack, Muted, PageHeader, Screen, useIsDesktop } from '@/components/ui';
import { space } from '@/constants/theme';
import { useSignedIn } from '@/lib/account';
import { tmenu, ts } from '@/lib/i18n';
import { isSection } from '@/lib/settingsMenu';

/** One page of Réglages. On a wide screen the menu stays beside it. */
export default function SettingsSection() {
  const { section } = useLocalSearchParams<{ section: string }>();
  const desk = useIsDesktop();
  const known = isSection(section);
  const Body = known ? SECTION[section] : undefined;
  const guest = !useSignedIn();
  // A link to the page of something a guest does not have: say so, with the way in.
  const absent = guest && (section === 'today' || section === 'nav');
  return (
    <Screen>
      <PageHeader back title={desk || !known ? ts.title : tmenu.rows[section]} onClose={() => goBack(desk ? '/' : '/settings')} />
      {!Body ? <Muted>{tmenu.missing}</Muted> : absent ? <SignInFirst text={tmenu.guestRows} /> : desk && known ? <SettingsPanes section={section} /> : <View style={{ gap: space.lg }}><Body /></View>}
    </Screen>
  );
}
