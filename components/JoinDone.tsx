import { type Href, router } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { ScopeChips } from '@/components/CircleCard';
import { PushPrompt } from '@/components/PushPrompt';
import { Body, Button, Card, Eyebrow, H2, Muted, usePalette } from '@/components/ui';
import { space } from '@/constants/theme';
import { allowedNotify, cleanScopes, type Scope } from '@/lib/circle';
import { type Joined, updateShare } from '@/lib/circleApi';
import { tcw } from '@/lib/circleWelcomeText';
import { tcircle, tpush } from '@/lib/i18n';
import { ONBOARDING_VERSION, useNavPrefs } from '@/lib/navPrefsStore';
import { tna } from '@/lib/nativeText';
import { pushSupport } from '@/lib/push';
import { usePushState } from '@/lib/pushState';

/** Joined: what one can do there, notifications in one step, then the owner's space. */
export function JoinDone({ joined, me }: { joined: Joined; me?: string }) {
  const c = usePalette();
  const [notify, setNotify] = useState<Scope[]>([]);
  const [error, setError] = useState('');
  const push = usePushState((s) => s.push);
  const owner = joined.owner_name || tcircle.someone;
  const scopes = cleanScopes(joined.scopes);
  const allowed = allowedNotify(joined);
  const support = pushSupport();

  // They came to help: a first start through an invitation skips the tour, which asks about one's own health.
  useEffect(() => {
    const prefs = useNavPrefs.getState();
    if (prefs.seen >= ONBOARDING_VERSION) return;
    prefs.finish();
    prefs.endSetup();
  }, []);

  return (
    <>
      <Card style={{ gap: space.sm }}>
        <H2 testID="join-done">{tcw.title(owner)}</H2>
        <Eyebrow>{tcw.shared}</Eyebrow>
        {scopes.map((s) => (
          <View key={s} testID="join-can">
            <Body>{tcircle.scopes[s]}</Body>
            <Muted>{tcw.can(s, joined.role, owner)}</Muted>
          </View>
        ))}
      </Card>

      <Card testID="join-notify" style={{ gap: space.md }}>
        <Eyebrow>{tcw.notifications}</Eyebrow>
        {allowed.length > 0 && (
          <>
            <Muted>{tcw.choose}</Muted>
            <ScopeChips
              allowed={allowed}
              value={notify}
              onChange={(next) => {
                setNotify(next);
                setError('');
                if (me) updateShare(joined.owner_id, me, { notify: next }).catch(() => setError(tcircle.error));
              }}
            />
          </>
        )}
        {error ? <Muted style={{ color: c.danger }}>{error}</Muted> : null}
        {scopes.includes('reminders') || scopes.includes('diabetes') ? <Muted>{tcw.alerts(owner)}</Muted> : null}
        {support === 'phone' ? (
          <Muted>{tna.circleWeb}</Muted>
        ) : support === 'install' ? (
          <Body testID="join-install">{tcw.install}</Body>
        ) : support === 'unsupported' ? (
          <Muted>{tpush.unsupported}</Muted>
        ) : push === 'on' ? (
          <Muted style={{ color: c.success }}>{tpush.on}</Muted>
        ) : (
          <PushPrompt bare text={tcw.pushWhy} />
        )}
      </Card>

      <Button icon="arrow-forward" label={tcw.open(owner)} onPress={() => router.replace(`/circle/${joined.owner_id}` as Href)} />
    </>
  );
}
