import { useEffect, useState } from 'react';
import { Button, Card, Eyebrow, Muted, Row, usePalette } from '@/components/ui';
import { SignInFirst } from '@/components/SignInFirst';
import { space } from '@/constants/theme';
import { tpush } from '@/lib/i18n';
import { disablePush, enablePush, isSubscribed, pushSupport, testPush } from '@/lib/push';
import { usePushState } from '@/lib/pushState';
import { ConsentFirst } from '@/components/Consent';
import { tco } from '@/lib/consentText';
import { useOnline } from '@/lib/sync';

/** Réglages: turn notifications on for this device, and send a test. */
export function PushCard() {
  const c = usePalette();
  const online = useOnline();
  const signedIn = online !== 'off';
  const support = pushSupport();
  const [on, setOn] = useState<boolean | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    isSubscribed().then(setOn, () => setOn(false));
  }, []);

  const run = (fn: () => Promise<void>) => async () => {
    setBusy(true);
    setNote('');
    try {
      await fn();
    } catch {
      setNote(tpush.error);
    } finally {
      setBusy(false);
    }
  };

  let body;
  if (support === 'install') body = <Muted>{tpush.install}</Muted>;
  else if (support === 'unsupported') body = <Muted>{tpush.unsupported}</Muted>;
  else if (!signedIn) body = <SignInFirst text={tpush.signInFirst} />;
  else if (on)
    body = (
      <>
        <Muted style={{ color: c.success }}>{tpush.on}</Muted>
        <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
          <Button icon="notifications-outline" label={tpush.test} disabled={busy} onPress={run(async () => setNote(tpush.testSent(await testPush())))} />
          <Button variant="soft" icon="notifications-off-outline" label={tpush.disable} disabled={busy} onPress={run(async () => { await disablePush(); setOn(false); void usePushState.getState().refresh(); })} />
        </Row>
      </>
    );
  else
    body = (
      <Button
        icon="notifications-outline"
        label={tpush.enable}
        disabled={busy || on === null}
        onPress={run(async () => {
          const r = await enablePush();
          setOn(r === 'on');
          void usePushState.getState().refresh();
          if (r === 'denied') setNote(tpush.denied);
        })}
      />
    );

  return (
    <Card style={{ gap: space.md }}>
      <Eyebrow>{tpush.title}</Eyebrow>
      <Muted>{tpush.intro}</Muted>
      {body}
      {note ? <Muted>{note}</Muted> : null}
      {online === 'local' && support === 'ok' ? <ConsentFirst text={`${tco.needPush} ${tco.pushOthers}`} /> : null}
      <Muted style={{ fontSize: 13 }}>{tpush.delay}</Muted>
    </Card>
  );
}
