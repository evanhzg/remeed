import { type Href, router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Platform, View } from 'react-native';
import { BrandMark } from '@/components/BrandMark';
import { DesignName } from '@/components/DesignName';
import { LookEditor } from '@/components/LookEditor';
import { MeedsLink } from '@/components/MeedsLink';
import { SignInFirst } from '@/components/SignInFirst';
import { Body, Button, Card, Display, Eyebrow, goBack, Icon, type IconName, Muted, PageHeader, Screen, Title, usePalette } from '@/components/ui';
import { font, space } from '@/constants/theme';
import { saveFile } from '@/lib/backup';
import { checkoutUrl, refreshDesign, useDesign, useDesignStore, withdraw } from '@/lib/designStore';
import { tde } from '@/lib/designText';
import { tna } from '@/lib/nativeText';
import { dateLocale, isFr } from '@/lib/i18n';
import { sellerReady } from '@/lib/seller';
import { useSync } from '@/lib/sync';

/** "remeed design", the paid plan: what it opens, its state, and the looks to try or to pick. */
export default function Design() {
  const c = usePalette();
  const active = useDesign();
  return (
    <Screen>
      <PageHeader back scrollTitle={<DesignName>remeed design</DesignName>} onClose={() => goBack('/settings')} />
      <View testID="design-hero" style={{ flexDirection: 'row', alignItems: 'center', gap: space.lg }}>
        <View aria-hidden>
          <BrandMark size={72} design />
        </View>
        <Title style={{ flex: 1, fontSize: 32, lineHeight: 38 }}>
          <DesignName>remeed design</DesignName>
        </Title>
      </View>
      <State />
      <Withdraw />
      <MeedsLink />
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
  const test = useDesignStore((s) => s.test);
  // Never sold without saying who sells.
  const selling = useDesignStore((s) => s.selling) && sellerReady();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [slow, setSlow] = useState(false);
  const [more, setMore] = useState(false);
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
      ) : Platform.OS !== 'web' ? (
        active ? null : <Body>{tna.design}</Body>
      ) : !selling && !test ? (
        active ? null : <Body>{tde.soon}</Body>
      ) : !signedIn ? (
        <SignInFirst text={tde.signIn} />
      ) : active && !until ? null : active && !more ? (
        <Button compact variant="ghost" icon="add" label={tde.more} onPress={() => setMore(true)} style={{ alignSelf: 'flex-start' }} />
      ) : (
        <View style={{ gap: space.sm }}>
          {test ? <Body style={{ color: c.warn }}>{tde.test}</Body> : null}
          {tde.order.map((line) => (
            <Body key={line}>
              <DesignName>{line}</DesignName>
            </Body>
          ))}
          <Button compact variant="ghost" icon="document-text-outline" label={tde.readTerms} onPress={() => router.push('/legal' as Href)} style={{ alignSelf: 'flex-start' }} />
          <Button label={busy ? tde.paying : tde.buy} disabled={busy} onPress={() => void buy()} />
          <Muted style={{ fontSize: 13 }}>{`${tde.terms} ${tde.stripe}`}</Muted>
        </View>
      )}
      {error ? <Muted style={{ color: c.danger }}>{error}</Muted> : null}
    </Card>
  );
}

/** The right to change one's mind: two steps, then a confirmation to keep. Shown as long as an order can be taken back. */
function Withdraw() {
  const c = usePalette();
  const until = useDesignStore((s) => s.withdrawUntil);
  const [step, setStep] = useState<'ask' | 'confirm' | 'busy'>('ask');
  const [done, setDone] = useState('');
  const [error, setError] = useState(false);
  if (!until && !done) return null;

  const confirm = async () => {
    setStep('busy');
    setError(false);
    try {
      setDone(new Date(await withdraw()).toLocaleString(dateLocale, { dateStyle: 'long', timeStyle: 'short' }));
    } catch {
      setError(true);
    }
    setStep('ask');
  };
  const keep = () => void saveFile(new File([`${tde.receiptTitle}\n\n${tde.cancelled(done)}\n`], 'remeed-retractation.txt', { type: 'text/plain' })).catch(() => {});

  return (
    <Card testID="design-withdraw" style={{ gap: space.md }}>
      <Eyebrow>{tde.cancelTitle}</Eyebrow>
      {done ? (
        <>
          <Body role="status">{tde.cancelled(done)}</Body>
          {Platform.OS === 'web' ? <Button variant="soft" icon="download-outline" label={tde.receipt} onPress={keep} /> : null}
        </>
      ) : (
        <>
          <Muted>{tde.cancelText(until!)}</Muted>
          {step === 'ask' ? (
            <Button variant="soft" label={tde.cancel} onPress={() => setStep('confirm')} />
          ) : (
            <View style={{ gap: space.sm }}>
              <Button variant="danger" label={step === 'busy' ? tde.cancelling : tde.cancelConfirm} disabled={step === 'busy'} onPress={() => void confirm()} />
              <Button variant="ghost" label={tde.cancelKeep} disabled={step === 'busy'} onPress={() => setStep('ask')} />
            </View>
          )}
        </>
      )}
      {error ? <Muted style={{ color: c.danger }}>{tde.cancelFailed}</Muted> : null}
    </Card>
  );
}
