import { type Href, router } from 'expo-router';
import { appVersion } from '@/lib/appVersion';
import { useEffect, useState } from 'react';
import { Platform, Pressable, View } from 'react-native';
import { NAV_META } from '@/components/navMeta';
import { RewardTiles } from '@/components/RewardTiles';
import { day, installed, useLastExport } from '@/components/SettingsSections';
import { useShownAccount } from '@/components/SyncCard';
import { Body, Card, Eyebrow, Icon, type IconName, Mono, Muted, Row, useIsDesktop, usePalette } from '@/components/ui';
import { font, radius, size, space } from '@/constants/theme';
import { needsBackup } from '@/lib/backup-format';
import { useCare, useHasDiabetes } from '@/lib/careStore';
import { tca } from '@/lib/careText';
import { useCgm } from '@/lib/cgmStore';
import { useDiabetes } from '@/lib/diabetesStore';
import { isBlank } from '@/lib/emergency';
import { useEmergency } from '@/lib/emergencyStore';
import { tem } from '@/lib/emergencyText';
import { tsrc } from '@/lib/sourcesText';
import { isFr, t, tmenu, ts, tsafe, tsen, tsync, ttoday } from '@/lib/i18n';
import { useMyColor } from '@/lib/myColor';
import { useNavPrefs } from '@/lib/navPrefsStore';
import { usePrefs } from '@/lib/prefs';
import { isSubscribed } from '@/lib/push';
import { useSignedIn } from '@/lib/account';
import { DIABETES_ROWS, guestRow, hrefOf, MENU, type RowKey } from '@/lib/settingsMenu';
import { tco } from '@/lib/consentText';
import { devEntry } from '@/lib/devEntry';
import { useOnline, useSync } from '@/lib/sync';
import { accountName } from '@/lib/tutorText';
import { useTodayLayout } from '@/lib/todayStore';
import { usePump } from '@/lib/usePump';
import { tfor } from '@/lib/forText';
import { livePeople } from '@/lib/people';
import { usePeople } from '@/lib/peopleStore';

const web = Platform.OS === 'web';
const ICONS: Record<RowKey, IconName> = {
  account: 'person-circle-outline', care: 'heart-outline', people: 'people-circle-outline', diabetes: 'water-outline', sensor: 'pulse-outline', meals: 'restaurant-outline', emergency: 'medkit-outline', sources: 'git-network-outline', look: 'contrast-outline', today: 'sunny-outline', nav: 'apps-outline', push: 'notifications-outline',
  widget: 'phone-portrait-outline', shortcuts: 'flash-outline', install: 'download-outline', circle: 'people-outline', data: 'archive-outline',
};

type Value = { text: string; warn?: boolean };

/** What each row says of its page, so that most answers need no tap. */
function useValues(): Partial<Record<RowKey, Value>> {
  const unit = useDiabetes((s) => s.settings.unit);
  const pump = usePump();
  const sensor = useCgm((s) => s.status);
  const theme = usePrefs((s) => s.theme);
  const tabs = useNavPrefs((s) => s.tabs);
  const online = useOnline() === 'on';
  const hidden = useTodayLayout().hidden.length;
  const follows = useCare((s) => s.care?.measures.length ?? 0);
  const others = usePeople((s) => livePeople(s.people).length);
  const card = useEmergency((s) => !isBlank(s.card));
  // The freshest of the account sync and the sensor.
  const updated = Math.max(Date.parse(useSync((s) => s.lastSync) ?? '') || 0, Date.parse(sensor?.lastFetch ?? '') || 0) || null;
  const [push, setPush] = useState<boolean | undefined>(undefined);
  const [last] = useLastExport();
  useEffect(() => {
    isSubscribed().then(setPush, () => setPush(false));
  }, []);
  return {
    // How many, not which: this list is easily seen over a shoulder.
    care: { text: follows ? tca.measuresN(follows) : tca.rowNone },
    people: { text: others ? tfor.rowCount(others) : tfor.rowNone },
    diabetes: { text: `${unit} · ${pump ? tmenu.pump : tmenu.pens}` },
    sensor: sensor?.status === 'connected' ? { text: tsen.names[sensor.provider ?? 'carelink'] } : sensor ? { text: tmenu.toFix, warn: true } : { text: tmenu.notConnected },
    emergency: { text: card ? tem.on : tem.off },
    sources: updated ? { text: tsrc.rowUpdated(t.ago(Math.max(0, Math.floor((Date.now() - updated) / 60_000)))) } : undefined,
    look: { text: `${{ auto: ts.auto, light: ts.light, dark: ts.dark }[theme]} · ${isFr ? 'Français' : 'English'}` },
    today: { text: hidden ? ttoday.hidden(hidden) : ttoday.all },
    nav: { text: tabs.map((id) => NAV_META[id].label).join(', ') },
    push: push === undefined ? undefined : { text: push ? tmenu.on : tmenu.off },
    data: last === undefined ? undefined : { text: last ? day(last) : tmenu.neverSaved, warn: !online && needsBackup(last, Date.now()) },
  };
}

/** Réglages at a glance: the account, then every page by group, with what it is set to. `current`: the one shown beside (wide screens). */
export function SettingsMenu({ current }: { current?: RowKey }) {
  const c = usePalette();
  const desk = useIsDesktop();
  const values = useValues();
  const color = useMyColor((s) => s.color);
  const { status, email: address, away, kept } = useShownAccount();
  const email = address && accountName(address);
  const signedIn = !!email;
  // Beside its page, a row swaps the page; alone, it opens it.
  const open = (k: RowKey) => (desk && hrefOf(k).startsWith('/settings/') ? router.replace(hrefOf(k) as Href) : router.push(hrefOf(k) as Href));
  const diabetes = useHasDiabetes();
  const guest = !useSignedIn();
  // The widget is an iPhone one: not offered on Android.
  const android = web && /Android/.test(navigator.userAgent);
  const shown = (k: RowKey) => (guest && !guestRow(k) ? false : !diabetes && DIABETES_ROWS.includes(k) ? false : k === 'install' ? web && !installed() : k === 'widget' ? web && !android : k === 'push' || k === 'sensor' ? web : true);

  return (
    <View testID="settings-menu" style={{ gap: space.md }}>
      <Pressable
        accessibilityRole="link"
        accessibilityLabel={`${tmenu.rows.account}, ${signedIn ? email : tmenu.signedOut}`}
        aria-current={current === 'account' ? 'page' : undefined}
        onPress={() => open('account')}>
        {({ pressed }) => (
          <Card style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, backgroundColor: pressed || current === 'account' ? c.accentSoft : c.surface }}>
            <View style={{ width: 44, height: 44, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: color && signedIn ? c.goal[color as keyof typeof c.goal] : c.accent }}>
              {signedIn ? <Body style={{ color: c.onAccent, fontFamily: font.textMedium, fontSize: 18 }}>{email!.charAt(0).toUpperCase()}</Body> : <Icon name="person-outline" size={22} color={c.onAccent} />}
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <Body style={{ fontFamily: font.textMedium }}>{signedIn ? email : tmenu.signIn}</Body>
              <Muted style={{ fontSize: 13, color: !away && (status === 'error' || status === 'other') ? c.danger : c.muted }}>
                {!signedIn ? tmenu.signedOut : kept ? tmenu.local : away ? (status === 'error' ? tsync.away : tmenu.syncing) : status === 'other' ? tsafe.otherTitle : status === 'error' ? tmenu.syncError : status === 'consent' ? tmenu.local : status === 'syncing' ? tmenu.syncing : tmenu.sync}
              </Muted>
            </View>
            <Icon name="chevron-forward" size={18} color={c.muted} />
          </Card>
        )}
      </Pressable>

      {devEntry ? (
        <Pressable accessibilityRole="link" accessibilityLabel={devEntry.title} onPress={() => router.push(devEntry!.path as Href)}>
          {({ pressed }) => (
            <Card style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, backgroundColor: pressed ? c.accentSoft : c.surface }}>
              <Icon name="map-outline" size={20} color={c.accentText} />
              <View style={{ flex: 1, gap: 2 }}>
                <Body style={{ fontFamily: font.textMedium }}>{devEntry!.title}</Body>
                <Muted style={{ fontSize: 13 }}>{devEntry!.hint}</Muted>
              </View>
              <Icon name="chevron-forward" size={16} color={c.muted} />
            </Card>
          )}
        </Pressable>
      ) : null}

      <RewardTiles />

      {MENU.map((g) => (
        <View key={g.key} style={{ gap: 6 }}>
          <Eyebrow>{tmenu.groups[g.key]}</Eyebrow>
          <Card style={{ padding: 0, overflow: 'hidden' }}>
            {g.rows.filter(shown).map((k, i) => {
              const v = values[k];
              return (
                <Pressable
                  key={k}
                  accessibilityRole="link"
                  accessibilityLabel={v ? `${tmenu.rows[k]}, ${v.text}` : tmenu.rows[k]}
                  aria-current={current === k ? 'page' : undefined}
                  onPress={() => open(k)}
                  style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: size.tap, paddingHorizontal: space.md, borderTopWidth: i ? 1 : 0, borderTopColor: c.line, backgroundColor: pressed || current === k ? c.accentSoft : 'transparent' })}>
                  <Icon name={ICONS[k]} size={20} color={c.accentText} />
                  {/* The value goes under the name when both don't fit on a line. */}
                  <View style={{ flex: 1, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: space.md, paddingVertical: 4 }}>
                  <Body style={{ flexShrink: 1 }}>{tmenu.rows[k]}</Body>
                  <Row style={{ flexGrow: 1, flexShrink: 1, justifyContent: 'flex-end', gap: 6 }}>
                    {k === 'circle' && color ? <View style={{ width: 14, height: 14, borderRadius: 7, backgroundColor: c.goal[color as keyof typeof c.goal] }} /> : null}
                    {v ? <Mono style={{ flexShrink: 1, color: v.warn ? c.warn : c.muted, fontSize: 13 }}>{v.text}</Mono> : null}
                  </Row>
                  </View>
                  <Icon name="chevron-forward" size={16} color={c.muted} />
                </Pressable>
              );
            })}
          </Card>
        </View>
      ))}
      {guest ? <Muted testID="settings-guest" style={{ fontSize: 13, textAlign: 'center' }}>{tmenu.guestRows}</Muted> : null}
      <Muted testID="settings-about" style={{ fontSize: 13, textAlign: 'center' }}>{`${ts.version(appVersion())} · ${status === 'consent' || kept ? tco.no : signedIn ? tsync.privacy : ts.localOnly}`}</Muted>
    </View>
  );
}
