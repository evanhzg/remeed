import { useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';
import { SettingsPanes } from '@/components/SettingsPanes';
import { SECTION } from '@/components/SettingsSections';
import { goBack, Muted, PageHeader, Screen, useIsDesktop } from '@/components/ui';
import { space } from '@/constants/theme';
import { tmenu, ts } from '@/lib/i18n';
import { isSection } from '@/lib/settingsMenu';

/** One page of Réglages. On a wide screen the menu stays beside it. */
export default function SettingsSection() {
  const { section } = useLocalSearchParams<{ section: string }>();
  const desk = useIsDesktop();
  const known = isSection(section);
  const Body = known ? SECTION[section] : undefined;
  return (
    <Screen>
      <PageHeader back title={desk || !known ? ts.title : tmenu.rows[section]} onClose={() => goBack(desk ? '/' : '/settings')} />
      {!Body ? <Muted>{tmenu.missing}</Muted> : desk && known ? <SettingsPanes section={section} /> : <View style={{ gap: space.lg }}><Body /></View>}
    </Screen>
  );
}
