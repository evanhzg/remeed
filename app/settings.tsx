import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import { type Href, router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Platform, View } from 'react-native';
import { CarelinkCard } from '@/components/CarelinkCard';
import { CircleCard } from '@/components/CircleCard';
import { ColorSwatches } from '@/components/PersonColors';
import { PushCard } from '@/components/PushCard';
import { WidgetCard } from '@/components/WidgetCard';
import { SyncCard } from '@/components/SyncCard';
import { NAV_META } from '@/components/navMeta';
import { NavPicker, TopicsPicker } from '@/components/NavPicker';
import { hiddenTabs } from '@/lib/navPrefs';
import { useNavPrefs } from '@/lib/navPrefsStore';
import { useSync } from '@/lib/sync';
import { Body, Button, Card, Eyebrow, Muted, Screen, usePalette, PageHeader, goBack, pressedState } from '@/components/ui';
import { eraseData, exportData, isIos, pickFile, restoreData } from '@/lib/backup';
import { LAST_EXPORT_KEY, needsBackup, parseBackup } from '@/lib/backup-format';
import { isFr, tm, tpc, ts, tsu, tsync } from '@/lib/i18n';
import { useMyColor } from '@/lib/myColor';
import { LANG_KEY, usePrefs, type ThemePref } from '@/lib/prefs';
import { space } from '@/constants/theme';

const web = Platform.OS === 'web';

const day = (iso: string) =>
  new Date(iso).toLocaleDateString(isFr ? 'fr-FR' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric' });

type InstallPrompt = Event & { prompt: () => Promise<unknown> };
type InstallWindow = Window & { __remeedInstall?: InstallPrompt };

/** Full reload so every store is read again from storage. */
const restart = () => window.location.reload();

export default function Settings() {
  const syncedAs = useSync((st) => (st.status !== 'off' ? st.email : undefined));
  const c = usePalette();
  const { theme, setTheme } = usePrefs();
  const tabs = useNavPrefs((p) => p.tabs);
  const topics = useNavPrefs((p) => p.topics);
  const [lastExport, setLastExport] = useState<string | null | undefined>(undefined);
  const [error, setError] = useState('');

  useEffect(() => {
    AsyncStorage.getItem(LAST_EXPORT_KEY).then(setLastExport);
  }, []);

  const run = (action: () => Promise<void>) => () => {
    setError('');
    action().catch(() => setError(ts.failed));
  };

  const doExport = run(async () => {
    const at = await exportData();
    if (at) setLastExport(at);
  });

  const doImport = run(async () => {
    const backup = parseBackup(await pickFile());
    if (!backup) return setError(ts.badFile);
    if (!window.confirm(ts.confirmImport(day(backup.exportedAt)))) return;
    await restoreData(backup);
    restart();
  });

  const doErase = run(async () => {
    if (!window.confirm(ts.confirmErase)) return;
    await eraseData();
    restart();
  });

  const setLang = (lang: 'fr' | 'en') =>
    run(async () => {
      await AsyncStorage.setItem(LANG_KEY, lang);
      restart();
    })();

  const themes: { key: ThemePref; label: string }[] = [
    { key: 'auto', label: ts.auto },
    { key: 'light', label: ts.light },
    { key: 'dark', label: ts.dark },
  ];

  return (
    <Screen>
      <PageHeader back title={ts.title} onClose={() => goBack('/')} />

      <Card style={{ gap: space.md }} testID="nav-settings">
        <Eyebrow>{tsu.settings}</Eyebrow>
        <Muted>{tsu.settingsHint}</Muted>
        <TopicsPicker topics={topics} onChange={(t) => useNavPrefs.getState().setTopics(t)} />
        <NavPicker tabs={tabs} onChange={(t) => useNavPrefs.getState().setTabs(t)} />
        {hiddenTabs(tabs).length > 0 && (
          <View style={{ gap: space.sm }}>
            <Eyebrow>{tsu.others}</Eyebrow>
            <Muted>{tsu.othersHint}</Muted>
            {hiddenTabs(tabs).map((id) => (
              <Button key={id} variant="soft" icon={NAV_META[id].icon} label={NAV_META[id].label} accessibilityLabel={tsu.open(NAV_META[id].label)} onPress={() => router.push(NAV_META[id].href as Href)} />
            ))}
          </View>
        )}
        <Button variant="ghost" icon="options-outline" label={tsu.redo} onPress={() => router.push('/welcome' as Href)} />
      </Card>

      <SyncCard />
      <MyColorCard />
      <CircleCard />
      {web && <PushCard />}
      {web && <WidgetCard />}
      {web && <CarelinkCard />}

      <Card style={{ gap: space.md }}>
        <Eyebrow>{ts.backup}</Eyebrow>
        {lastExport !== undefined && (
          <>
            <Body>{lastExport ? ts.lastExport(day(lastExport)) : ts.neverExported}</Body>
            {needsBackup(lastExport, Date.now()) && <Muted style={{ color: c.warn }}>{ts.nudge}</Muted>}
          </>
        )}
        <Button icon="download-outline" label={ts.exportData} onPress={doExport} />
        {web && <Button variant="soft" icon="push-outline" label={ts.importData} onPress={doImport} />}
        {error ? <Muted style={{ color: c.danger }}>{error}</Muted> : null}
      </Card>

      {web && <Install />}

      <Button variant="soft" icon="restaurant-outline" label={tm.title} onPress={() => router.push('/meals' as Href)} />

      <Card style={{ gap: space.md }}>
        {/* Changing language needs a page reload, so it is offered on web only. */}
        {web && (
          <>
            <Eyebrow>{ts.language}</Eyebrow>
            <Choices
              value={isFr ? 'fr' : 'en'}
              options={[
                { key: 'fr', label: 'Français' },
                { key: 'en', label: 'English' },
              ]}
              onChange={setLang}
            />
          </>
        )}
        <Eyebrow>{ts.theme}</Eyebrow>
        <Choices value={theme} options={themes} onChange={setTheme} />
      </Card>

      <Card style={{ gap: space.sm }}>
        <Eyebrow>{ts.about}</Eyebrow>
        <Body>{ts.version(Constants.expoConfig?.version ?? '')}</Body>
        <Muted>{syncedAs ? tsync.privacy : ts.localOnly}</Muted>
      </Card>

      {web && <Button variant="danger" icon="trash-outline" label={ts.erase} onPress={doErase} />}
    </Screen>
  );
}

function Choices<K extends string>({ value, options, onChange }: { value: K; options: { key: K; label: string }[]; onChange: (k: K) => void }) {
  return (
    <View style={{ flexDirection: 'row', gap: space.sm }}>
      {options.map((o) => (
        <Button
          key={o.key}
          label={o.label}
          variant={o.key === value ? 'primary' : 'soft'}
          {...pressedState(o.key === value)}
          onPress={() => onChange(o.key)}
          style={{ flex: 1, paddingHorizontal: space.sm }}
        />
      ))}
    </View>
  );
}

function Install() {
  const [prompt, setPrompt] = useState(() => (window as InstallWindow).__remeedInstall);

  useEffect(() => {
    const onReady = () => setPrompt((window as InstallWindow).__remeedInstall);
    window.addEventListener('remeed-installable', onReady);
    return () => window.removeEventListener('remeed-installable', onReady);
  }, []);

  const standalone =
    window.matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
  if (standalone) return null;

  const install = async () => {
    await prompt?.prompt();
    // The event can only be used once.
    delete (window as InstallWindow).__remeedInstall;
    setPrompt(undefined);
  };

  return (
    <Card style={{ gap: space.md }}>
      <Eyebrow>{ts.install}</Eyebrow>
      {prompt ? (
        <Button variant="soft" icon="phone-portrait-outline" label={ts.installButton} onPress={install} />
      ) : isIos() ? (
        <>
          <Body>{ts.installIos}</Body>
          <Muted>{ts.installIosData}</Muted>
        </>
      ) : (
        <Body>{ts.installOther}</Body>
      )}
    </Card>
  );
}

/** "Ma couleur": how I appear on shared goals. Kept on this device, and on my profile once signed in. */
function MyColorCard() {
  const color = useMyColor((s) => s.color);
  const setColor = useMyColor((s) => s.setColor);
  return (
    <Card style={{ gap: space.sm }} testID="my-color">
      <Eyebrow>{tpc.title}</Eyebrow>
      <Muted>{tpc.hint}</Muted>
      <ColorSwatches value={color} onChange={setColor} />
      {color ? <Button compact variant="ghost" icon="close" label={tpc.auto} onPress={() => setColor(undefined)} style={{ alignSelf: 'flex-start' }} /> : null}
    </Card>
  );
}
