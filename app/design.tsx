import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { LookEditor } from '@/components/LookEditor';
import { SignInFirst } from '@/components/SignInFirst';
import { Body, Button, Card, Display, Eyebrow, goBack, Icon, type IconName, Muted, PageHeader, Screen, usePalette } from '@/components/ui';
import { font, space } from '@/constants/theme';
import { checkoutUrl, refreshDesign, useDesign, useDesignStore } from '@/lib/designStore';
import { tde } from '@/lib/designText';
import { isFr } from '@/lib/i18n';
import { useSync } from '@/lib/sync';

/** "remeed design", the paid plan: what it opens, its state, and the looks to try or to pick. */
export default function Design() {
  const c = usePalette();
  const active = useDesign();
  return (
    <Screen>
      <PageHeader back title="remeed design" onClose={() => goBack('/settings')} />
      <State />
      {/* Remounted when the plan opens: the tried look gives way to the kept one. */}
      <LookEditor key={String(active)} />
      <Card style={{ gap: space.md }}>
        <Eyebrow>{tde.gives}</Eyebrow>
        {tde.features.map((f) => (
          <View key={f.title} style={{ flexDirection: 'row', gap: space.md }}>
            <Icon name={f.icon as IconName} size={22} color={c.accentText} />
            <View style={{ flex: 1, gap: 2 }}>
              <Body style={{ fontFamily: font.textMedium }}>{f.title}</Body>
              <Muted style={{ fontSize: 14 }}>{f.text}</Muted>
            </View>
          </View>
        ))}
      </Card>
    </Screen>
  );
}

function State() {
  const c = usePalette();
  const { paid } = useLocalSearchParams<{ paid?: string }>();
  const signedIn = useSync((s) => s.status !== 'off');
  const active = useDesign();
  const until = useDesignStore((s) => s.plan?.until ?? null);
  const selling = useDesignStore((s) => s.selling);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [slow, setSlow] = useState(false);
  const waiting = paid === '1' && signedIn && !active;

  useEffect(() => {
    if (signedIn) void refreshDesign(true);
  }, [signedIn]);
  // Back from Stripe: its confirmation reaches the server within seconds.
  useEffect(() => {
    if (!waiting) return;
    let n = 0;
    const id = setInterval(() => {
      n += 1;
      if (n === 10) setSlow(true);
      if (n < 10 || n % 10 === 0) void refreshDesign(true);
    }, 2000);
    return () => clearInterval(id);
  }, [waiting]);

  const buy = async () => {
    setBusy(true);
    setError('');
    try {
      window.location.assign(await checkoutUrl(isFr ? 'fr' : 'en'));
    } catch {
      setError(tde.failed);
      setBusy(false);
    }
  };

  return (
    <Card testID="design-state" style={{ gap: space.md }}>
      {active ? <Body style={{ fontFamily: font.textMedium, color: c.success }}>{until ? tde.activeUntil(until) : tde.activeForever}</Body> : <Display style={{ fontSize: 26 }}>{tde.price}</Display>}
      <Muted>{tde.intro}</Muted>
      {waiting ? (
        <Body>{slow ? tde.slow : tde.confirming}</Body>
      ) : !selling ? (
        active ? null : <Body>{tde.soon}</Body>
      ) : !signedIn ? (
        <SignInFirst text={tde.signIn} />
      ) : active && !until ? null : (
        <View style={{ gap: space.sm }}>
          <Button icon="card-outline" label={busy ? tde.paying : active ? `${tde.more}, ${tde.price}` : tde.buy} variant={active ? 'soft' : 'primary'} disabled={busy} onPress={() => void buy()} />
          <Muted style={{ fontSize: 13 }}>{`${tde.once} ${tde.stripe}`}</Muted>
        </View>
      )}
      {error ? <Muted style={{ color: c.danger }}>{error}</Muted> : null}
    </Card>
  );
}
