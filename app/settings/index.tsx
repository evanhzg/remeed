import { SettingsMenu } from '@/components/SettingsMenu';
import { SettingsPanes } from '@/components/SettingsPanes';
import { goBack, PageHeader, Screen, useIsDesktop } from '@/components/ui';
import { ts } from '@/lib/i18n';

/** Réglages: a menu that fits the screen; each row says what it is set to and opens its own page. */
export default function Settings() {
  const desk = useIsDesktop();
  return (
    <Screen>
      <PageHeader back title={ts.title} onClose={() => goBack('/')} />
      {desk ? <SettingsPanes section="account" /> : <SettingsMenu />}
    </Screen>
  );
}
