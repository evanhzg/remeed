import { savedTextSize, setTextSize } from '@/lib/textScale';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { type Href, router } from 'expo-router';
import { type ReactNode, useEffect, useState } from 'react';
import { Image, Platform, Pressable, View } from 'react-native';
import { CareSettings } from '@/components/CareSettings';
import { CircleCard } from '@/components/CircleCard';
import { DayPushCard } from '@/components/DayPushCard';
import { DesignLink } from '@/components/DesignLink';
import { NavPicker, TopicsPicker } from '@/components/NavPicker';
import { NAV_META } from '@/components/navMeta';
import { ColorSwatches } from '@/components/PersonColors';
import { PeopleSettings } from '@/components/People';
import { PushCard } from '@/components/PushCard';
import { QuietHours } from '@/components/QuietHours';
import { SensorCard } from '@/components/SensorCard';
import { Shortcuts } from '@/components/Shortcuts';
import { OnlineCopy, StorageCard } from '@/components/Consent';
import { SyncCard } from '@/components/SyncCard';
import { TutorsEntry } from '@/components/Tutors';
import { TodaySettings } from '@/components/TodaySettings';
import { ThemePicker } from '@/components/ThemePicker';
import { Body, Button, Card, Eyebrow, Muted, pressedState, Row, usePalette } from '@/components/ui';
import { WidgetCard } from '@/components/WidgetCard';
import { WrappedLink } from '@/components/WrappedLink';
import { space } from '@/constants/theme';
import { useWriting } from '@/lib/writingPrefs';
import { eraseData, exportData, isIos, pickFile, restoreData } from '@/lib/backup';
import { LAST_EXPORT_KEY, needsBackup, parseBackup } from '@/lib/backup-format';
import { tde } from '@/lib/designText';
import { isFr, tmenu, tpc, ts, tsafe, tsu, ttr, tw, dateLocale } from '@/lib/i18n';
import { useMyColor } from '@/lib/myColor';
import { hiddenTabs } from '@/lib/navPrefs';
import { useNavPrefs } from '@/lib/navPrefsStore';
import { LANG_KEY } from '@/lib/prefs';
import { tco } from '@/lib/consentText';
import { inApp, SITE } from '@/lib/site';
import { clearPersonalData, PhotosNotErased, signOut, useOnline, useSync } from '@/lib/sync';
import type { Section } from '@/lib/settingsMenu';

const web = Platform.OS === 'web';

export const day = (iso: string) =>
  new Date(iso).toLocaleDateString(dateLocale, { day: 'numeric', month: 'long', year: 'numeric' });

type InstallPrompt = Event & { prompt: () => Promise<unknown> };
type InstallWindow = Window & { __remeedInstall?: InstallPrompt };

/** Full reload so every store is read again from storage. */
const restart = () => window.location.reload();

/** What each page of Réglages holds. */
export const SECTION: Record<Section, () => ReactNode> = {
  account: () => (
    <>
      <SyncCard />
      <StorageCard />
    </>
  ),
  care: () => <CareSettings />,
  people: () => <PeopleSettings />,
  sensor: () => <SensorCard />,
  look: () => <Look />,
  shortcuts: () => <Shortcuts />,
  today: () => <TodaySettings />,
  nav: () => <Navigation />,
  push: () => (
    <>
      <PushCard />
      <QuietHours />
      <DayPushCard />
    </>
  ),
  widget: () => <WidgetCard />,
  install: () => <Install />,
  circle: () => (
    <>
      <TutorsEntry />
      <CircleCard />
      <MyColorCard />
    </>
  ),
  data: () => <Data />,
};

function Look() {
  const capitalize = useWriting((s) => s.capitalize);
  const [textSize, setSize] = useState(savedTextSize);
  const setLang = (lang: 'fr' | 'en') => void AsyncStorage.setItem(LANG_KEY, lang).then(restart);
  return (
    <>
      <Card style={{ gap: space.md }}>
        <Eyebrow>{ts.theme}</Eyebrow>
        <ThemePicker />
      </Card>
      {/* A phone's native app follows the system's text size by itself. */}
      {web && (
        <Card testID="text-size" style={{ gap: space.md }}>
          <Eyebrow>{ts.textSize}</Eyebrow>
          <Choices
            value={textSize}
            options={(['normal', 'large', 'larger'] as const).map((key) => ({ key, label: ts.textSizes[key] }))}
            onChange={(k) => {
              setTextSize(k);
              setSize(k);
            }}
          />
          <Muted style={{ fontSize: 13 }}>{ts.textSizeHint}</Muted>
        </Card>
      )}
      <DesignLink text={tde.features[0].text} />
      {/* Changing language needs a page reload, so it is offered on web only. */}
      {web && (
        <Card style={{ gap: space.md }}>
          <Eyebrow>{ts.language}</Eyebrow>
          <Choices
            value={isFr ? 'fr' : 'en'}
            options={[
              { key: 'fr', label: 'Français' },
              { key: 'en', label: 'English' },
            ]}
            onChange={setLang}
          />
        </Card>
      )}
      <Card style={{ gap: space.md }}>
        <Eyebrow>{tw.title}</Eyebrow>
        <Muted>{tw.hint}</Muted>
        <Choices
          value={capitalize ? 'on' : 'off'}
          options={[
            { key: 'on', label: tw.on },
            { key: 'off', label: tw.off },
          ]}
          onChange={(k) => useWriting.getState().setCapitalize(k === 'on')}
        />
      </Card>
      {web && <IconCard />}
    </>
  );
}

function Navigation() {
  const tabs = useNavPrefs((p) => p.tabs);
  const topics = useNavPrefs((p) => p.topics);
  return (
    <View style={{ gap: space.lg }} testID="nav-settings">
      {hiddenTabs(tabs).length > 0 && (
        <Card style={{ gap: space.sm }}>
          <Eyebrow>{tsu.others}</Eyebrow>
          <Muted>{tsu.othersHint}</Muted>
          {hiddenTabs(tabs).map((id) => (
            <Button key={id} variant="soft" icon={NAV_META[id].icon} label={NAV_META[id].label} accessibilityLabel={tsu.open(NAV_META[id].label)} onPress={() => router.push(NAV_META[id].href as Href)} />
          ))}
        </Card>
      )}
      <Card style={{ gap: space.md }}>
        <Eyebrow>{tmenu.order}</Eyebrow>
        <NavPicker tabs={tabs} onChange={(t) => useNavPrefs.getState().setTabs(t)} />
      </Card>
      <Card style={{ gap: space.md }}>
        <Eyebrow>{tsu.settings}</Eyebrow>
        <Muted>{tsu.settingsHint}</Muted>
        <TopicsPicker topics={topics} onChange={(t) => useNavPrefs.getState().setTopics(t)} />
        <Button variant="ghost" icon="options-outline" label={tsu.redo} onPress={() => router.push('/welcome' as Href)} />
      </Card>
    </View>
  );
}

/** The day of the last export; undefined until read, null if never. */
export function useLastExport() {
  const [last, setLast] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    AsyncStorage.getItem(LAST_EXPORT_KEY).then(setLast);
  }, []);
  return [last, setLast] as const;
}

function Data() {
  const c = usePalette();
  const [lastExport, setLastExport] = useLastExport();
  const signedIn = useSync((s) => s.status !== 'off' && s.status !== 'other');
  // Synced, the data doesn't exist only here.
  const online = useOnline() === 'on';
  const [error, setError] = useState('');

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
    // Signed in, the next sync would bring everything back.
    await signOut();
    await clearPersonalData().catch((e) => {
      if (!(e instanceof PhotosNotErased)) throw e;
      window.alert(tsafe.notErased);
    });
    await eraseData();
    restart();
  });

  return (
    <>
      <Card style={{ gap: space.md }}>
        <Eyebrow>{ts.backup}</Eyebrow>
        {lastExport !== undefined && (
          <>
            <Body>{lastExport ? ts.lastExport(day(lastExport)) : ts.neverExported}</Body>
            {!online && needsBackup(lastExport, Date.now()) && <Muted style={{ color: c.warn }}>{ts.nudge}</Muted>}
          </>
        )}
        <Button icon="download-outline" label={ts.exportData} onPress={doExport} />
        {web && <Button variant="soft" icon="push-outline" label={ts.importData} onPress={doImport} />}
        {error ? <Muted style={{ color: c.danger }}>{error}</Muted> : null}
      </Card>
      {web && signedIn && (
        <Card style={{ gap: space.sm }}>
          <Eyebrow>{tco.copyTitle}</Eyebrow>
          <OnlineCopy />
        </Card>
      )}
      {web && (
        <Card style={{ gap: space.md }}>
          <Eyebrow>{tmenu.eraseTitle}</Eyebrow>
          <Muted>{tmenu.eraseHint}</Muted>
          <Button variant="danger" icon="trash-outline" label={ts.erase} onPress={doErase} />
        </Card>
      )}
      <WrappedLink />
      <Card style={{ gap: space.sm }} testID="privacy">
        <Eyebrow>{tsafe.privacyTitle}</Eyebrow>
        {tsafe.privacyLines.map((line) => (
          <Muted key={line}>{line}</Muted>
        ))}
        <Button compact variant="ghost" icon="document-text-outline" label={tde.legal} onPress={() => router.push('/legal?part=donnees' as Href)} style={{ alignSelf: 'flex-start' }} />
      </Card>
    </>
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

/** Running from the home screen already. */
export const installed = () => web && (window.matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true);

function Install() {
  const [prompt, setPrompt] = useState(() => (window as InstallWindow).__remeedInstall);

  useEffect(() => {
    const onReady = () => setPrompt((window as InstallWindow).__remeedInstall);
    window.addEventListener('remeed-installable', onReady);
    return () => window.removeEventListener('remeed-installable', onReady);
  }, []);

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

type IconWindow = Window & { __remeedIcon?: (kind: string) => void };

/** The app icon, in relief or flat. Phones read it when the app is added to the home screen, so this hands over a link. */
function IconCard() {
  const c = usePalette();
  const [kind, setKind] = useState(() => (localStorage.getItem('remeed-icon') === 'plat' ? 'plat' : 'relief'));
  const [copied, setCopied] = useState(false);
  const choose = (k: string) => {
    localStorage.setItem('remeed-icon', k);
    (window as IconWindow).__remeedIcon?.(k);
    setKind(k);
    setCopied(false);
  };
  return (
    <Card style={{ gap: space.md }} testID="icon-settings">
      <Eyebrow>{ttr.icon}</Eyebrow>
      <Row style={{ gap: space.lg }}>
        {(['relief', 'plat'] as const).map((k) => (
          <Pressable key={k} accessibilityRole="button" accessibilityLabel={k === 'plat' ? ttr.iconFlat : ttr.iconRelief} aria-pressed={kind === k} onPress={() => choose(k)} style={{ alignItems: 'center', gap: space.xs }}>
            <View style={{ padding: 3, borderRadius: 22, borderWidth: 2, borderColor: kind === k ? c.accent : 'transparent' }}>
              <Image source={{ uri: inApp(k === 'plat' ? '/flat/apple-touch-icon.png' : '/apple-touch-icon.png') }} style={{ width: 76, height: 76, borderRadius: 17 }} />
            </View>
            <Body style={{ fontSize: 14, color: kind === k ? c.accentText : c.ink2 }}>{k === 'plat' ? ttr.iconFlat : ttr.iconRelief}</Body>
          </Pressable>
        ))}
      </Row>
      <Muted>{ttr.iconHint}</Muted>
      {isIos() ? <Muted>{ttr.iconData}</Muted> : null}
      <Button
        variant="soft"
        icon="link-outline"
        label={copied ? ttr.iconCopied : ttr.iconCopy}
        onPress={() => void navigator.clipboard.writeText(`${SITE}/?icone=${kind}`).then(() => setCopied(true), () => undefined)}
      />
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
