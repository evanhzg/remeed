import { View } from 'react-native';
import { SettingsMenu } from '@/components/SettingsMenu';
import { SECTION } from '@/components/SettingsSections';
import { H2 } from '@/components/ui';
import { space } from '@/constants/theme';
import { tmenu } from '@/lib/i18n';
import type { Section } from '@/lib/settingsMenu';

/** Wide screens: the menu on the left, the chosen page on the right. */
export function SettingsPanes({ section }: { section: Section }) {
  const Body = SECTION[section];
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: space.xl }}>
      <View style={{ width: 340 }}>
        <SettingsMenu current={section} />
      </View>
      <View style={{ flex: 1, gap: space.lg }}>
        <H2 accessibilityRole="header">{tmenu.rows[section]}</H2>
        <Body />
      </View>
    </View>
  );
}
