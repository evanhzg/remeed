import { type Href, router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Platform, View } from 'react-native';
import { Body, Button, Card, Eyebrow, Muted, usePalette } from '@/components/ui';
import { radius, space } from '@/constants/theme';
import { saveFile } from '@/lib/backup';
import { useNothingOfMine } from '@/lib/circleHome';
import { circlesIBelong } from '@/lib/circleApi';
import { mayInterrupt } from '@/lib/consent';
import { useAnswer, useConsent } from '@/lib/consentStore';
import { tco } from '@/lib/consentText';
import { tna } from '@/lib/nativeText';
import { onlineCopy } from '@/lib/onlineCopy';
import { type EraseResult, keepHere, useOnline } from '@/lib/sync';
import { useTutors } from '@/lib/tutorApi';
import { ttu } from '@/lib/tutorText';

const openConsent = () => router.push('/consent' as Href);

/** What needs online storage, said once and quietly, and the way to the screen (app/consent.tsx). */
export function ConsentFirst({ text }: { text: string }) {
  return (
    <View testID="consent-first" style={{ gap: space.sm }}>
      <Muted>{text}</Muted>
      <Button compact variant="soft" icon="cloud-outline" label={tco.open} onPress={openConsent} style={{ alignSelf: 'flex-start' }} />
    </View>
  );
}

/** Réglages → Compte: whether the data is also online, and changing that. */
export function StorageCard() {
  const online = useOnline();
  const answer = useAnswer();
  const at = useConsent((s) => s.state?.at);
  const child = useTutorAnswers();
  if (online === 'off' || !answer) return null;
  return (
    <Card testID="storage-card" style={{ gap: space.md }}>
      <Eyebrow>{tco.card}</Eyebrow>
      <Body>{tco[answer]}</Body>
      {answer === 'yes' && at && !child ? <Muted>{tco.given(at)}</Muted> : null}
      {answer === 'no' ? <Muted>{tco.onlyHere}</Muted> : null}
      {child ? null : <Button variant="soft" icon="document-text-outline" label={answer === 'yes' ? tco.read : tco.open} onPress={openConsent} style={{ alignSelf: 'flex-start' }} />}
      {child ? <TutorAnswers /> : answer === 'yes' ? <StopStoring /> : null}
    </Card>
  );
}

/** Under 15, the answer is a Meed Tutor's (docs/TUTORS.md). The database holds it; this only says so. */
export function useTutorAnswers(): boolean {
  const { state } = useTutors();
  return !!state?.open && state.me?.band === 'child';
}
export function TutorAnswers() {
  return (
    <View testID="tutor-answers" style={{ gap: space.sm }}>
      <Muted>{ttu.tutorAnswers}</Muted>
      <Button compact variant="soft" icon="shield-checkmark-outline" label={ttu.seeTutors} onPress={() => router.push('/tutors' as Href)} style={{ alignSelf: 'flex-start' }} />
    </View>
  );
}

const WHY: Record<Exclude<EraseResult, 'done'>, string> = { other: tco.otherAccount, 'not-copied': tco.notCopied, 'not-erased': tco.notErased };

/** Copies everything here, then erases it online; says which step it is at, and why it stopped. */
export function useKeepHere() {
  const [step, setStep] = useState<'copy' | 'erase' | null>(null);
  const [error, setError] = useState('');
  const run = async (): Promise<boolean> => {
    setError('');
    setStep('copy');
    try {
      const r = await keepHere(setStep);
      if (r !== 'done') setError(WHY[r]);
      return r === 'done';
    } catch {
      setError(tco.failed);
      return false;
    } finally {
      setStep(null);
    }
  };
  return { busy: step !== null, progress: step === 'copy' ? tco.copying : step === 'erase' ? tco.erasing : '', error, run };
}

/** "Ne plus stocker en ligne". `open`: straight to the explanation, for an account that never answered and already has data online. */
export function StopStoring({ open, onDone, onCancel }: { open?: boolean; onDone?: () => void; onCancel?: () => void }) {
  const c = usePalette();
  const [asking, setAsking] = useState(!!open);
  const { busy, progress, error, run } = useKeepHere();
  if (!asking) return <Button variant="ghost" icon="cloud-offline-outline" label={tco.stop} onPress={() => setAsking(true)} style={{ alignSelf: 'flex-start' }} />;
  return (
    <View testID="stop-storing" style={{ gap: space.md, padding: space.md, borderRadius: radius.md, borderWidth: 1, borderColor: c.lineDefault }}>
      <Body accessibilityRole="header">{tco.stopTitle}</Body>
      {tco.stopLines.map((l) => (
        <Muted key={l}>{l}</Muted>
      ))}
      {Platform.OS === 'web' ? <OnlineCopy disabled={busy} /> : <Muted style={{ fontSize: 13 }}>{tna.files}</Muted>}
      <Button variant="danger" label={tco.stopConfirm} disabled={busy} onPress={() => void run().then((ok) => ok && onDone?.())} />
      <Button
        variant="ghost"
        label={tco.cancel}
        disabled={busy}
        onPress={() => {
          setAsking(false);
          onCancel?.();
        }}
      />
      {progress ? <Muted role="status">{progress}</Muted> : null}
      {error ? <Muted role="alert" style={{ color: c.danger }}>{error}</Muted> : null}
    </View>
  );
}

/** The file with everything online. Two taps: an iPhone only opens its share sheet right after one. */
export function OnlineCopy({ disabled }: { disabled?: boolean }) {
  const c = usePalette();
  const [file, setFile] = useState<File | null>(null);
  const [count, setCount] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);
  const prepare = () => {
    setFailed(false);
    setCount(0);
    onlineCopy(setCount)
      .then(setFile, () => setFailed(true))
      .finally(() => setCount(null));
  };
  return (
    <View testID="online-copy" style={{ gap: space.sm }}>
      <Muted style={{ fontSize: 13 }}>{tco.copyHint}</Muted>
      {file ? (
        <Button variant="soft" icon="download-outline" label={tco.copySave} onPress={() => void saveFile(file).catch(() => undefined)} />
      ) : (
        <Button variant="soft" icon="cloud-download-outline" label={count === null ? tco.copyPrepare : tco.copyBusy(count)} disabled={disabled || count !== null} onPress={prepare} />
      )}
      {failed ? <Muted role="alert" style={{ color: c.danger }}>{tco.copyFailed}</Muted> : null}
    </View>
  );
}

/** Once per opening of the app, whatever the page it is then on. */
let asked = false;

/**
 * Opens the question for someone signed in who hasn't answered: after signing in, and at the next
 * opening for an account from before it. Never for someone who said no, nor for someone who is only in
 * another person's circle and has nothing of their own to store.
 */
export function useConsentQuestion(path: string, ready: boolean) {
  const answer = useAnswer();
  const userId = useConsent((s) => s.userId);
  const checked = useConsent((s) => s.checked);
  const waiting = useOnline() === 'local' && answer === 'ask' && checked;
  const empty = useNothingOfMine();
  const may = mayInterrupt(path);
  useEffect(() => {
    if (asked || !ready || !waiting || !may || !userId) return;
    let alive = true;
    // Out of reach: not now rather than wrongly.
    const helps = empty ? circlesIBelong(userId).then((o) => o.length > 0, () => true) : Promise.resolve(false);
    void helps.then((h) => {
      if (!alive || h || asked) return;
      asked = true;
      openConsent();
    });
    return () => {
      alive = false;
    };
  }, [ready, waiting, may, userId, empty]);
}
