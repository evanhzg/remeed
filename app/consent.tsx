import { type Href, router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { StopStoring, TutorAnswers, useKeepHere, useTutorAnswers } from '@/components/Consent';
import { SignInFirst } from '@/components/SignInFirst';
import { Body, Button, Card, goBack, Icon, Muted, PageHeader, Screen, usePalette } from '@/components/ui';
import { font, size, space } from '@/constants/theme';
import { giveConsent, useAnswer, useConsent } from '@/lib/consentStore';
import { tco } from '@/lib/consentText';
import { tsync } from '@/lib/i18n';
import { syncNow, useOnline } from '@/lib/sync';

const leave = () => goBack('/' as Href);

/** Health data online, or not: what, why, where, who, how long. Two choices of the same weight, and nothing ticked in advance. */
export default function Consent() {
  const online = useOnline();
  const answer = useAnswer();
  const at = useConsent((s) => s.state?.at);
  const stored = useConsent((s) => s.state?.stored);
  const child = useTutorAnswers();
  const { terms } = tco;
  return (
    <Screen>
      <PageHeader title={terms.title} onClose={leave} />
      {online === 'off' ? <SignInFirst text={tsync.intro} /> : answer === 'yes' ? at ? <Body>{tco.given(at)}</Body> : null : <Body>{stored ? terms.introStored : terms.intro}</Body>}
      <Card testID="consent-terms" style={{ gap: space.lg }}>
        {terms.sections.map((s) => (
          <View key={s.title} style={{ gap: space.xs }}>
            <Body accessibilityRole="header" style={{ fontFamily: font.textMedium }}>
              {s.title}
            </Body>
            {s.lines.map((l) => (
              <Muted key={l}>{l}</Muted>
            ))}
          </View>
        ))}
        <Button compact variant="ghost" icon="document-text-outline" label={tco.more} onPress={() => router.push('/legal?part=donnees' as Href)} style={{ alignSelf: 'flex-start' }} />
      </Card>
      {online === 'off' ? null : child ? <TutorAnswers /> : answer === 'yes' ? <StopStoring onDone={leave} /> : answer ? <Choice /> : null}
    </Screen>
  );
}

function Choice() {
  const c = usePalette();
  const stored = useConsent((s) => s.state?.stored);
  const [ticked, setTicked] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  // Already something online, from before the question: keeping it here means copying it, then erasing.
  const [stopping, setStopping] = useState(false);
  const here = useKeepHere();

  const accept = async () => {
    if (!ticked) return setNote(tco.needBox);
    setBusy(true);
    setNote('');
    try {
      await giveConsent();
      void syncNow();
      leave();
    } catch (e) {
      setNote((e as { message?: string }).message === 'old_text' ? tco.oldText : tco.failed);
    } finally {
      setBusy(false);
    }
  };
  const keep = async () => {
    setNote('');
    if (stored) return setStopping(true);
    if (await here.run()) leave();
  };

  if (stopping) return <StopStoring open onDone={leave} onCancel={() => setStopping(false)} />;
  const off = busy || here.busy;
  const error = note || (here.error === tco.notCopied ? tco.failed : here.error);
  return (
    <Card style={{ gap: space.md }}>
      <Pressable
        accessibilityRole="checkbox"
        aria-checked={ticked}
        accessibilityLabel={tco.terms.box}
        disabled={off}
        onPress={() => {
          setTicked(!ticked);
          setNote('');
        }}
        style={{ flexDirection: 'row', gap: space.md, minHeight: size.tap, alignItems: 'flex-start' }}>
        <Icon name={ticked ? 'checkbox' : 'square-outline'} size={26} color={ticked ? c.accentText : c.ink2} />
        <Body style={{ flex: 1 }}>{tco.terms.box}</Body>
      </Pressable>
      {/* The same button twice: neither answer is pushed. */}
      <Button variant="outline" label={tco.accept} disabled={off} onPress={() => void accept()} />
      <Button variant="outline" label={tco.keep} disabled={off} onPress={() => void keep()} />
      {error ? <Muted role="alert" style={{ color: c.danger }}>{error}</Muted> : null}
      <Muted style={{ fontSize: 13 }}>{tco.keepHint}</Muted>
    </Card>
  );
}
