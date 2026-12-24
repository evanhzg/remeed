import { useEffect, useState } from 'react';
import { Button, Card, Eyebrow, Muted, Row, usePalette } from '@/components/ui';
import { space } from '@/constants/theme';
import { tpush } from '@/lib/i18n';
import { onReturn } from '@/lib/lifecycle';
import { tna } from '@/lib/nativeText';
import { disablePush, testPush } from '@/lib/push';
import { usePushState } from '@/lib/pushState';

/** Réglages → Notifications, in the iPhone and Android app: the phone rings the reminders by itself (lib/push.native.ts). */
export function PhoneRingsCard() {
  const c = usePalette();
  const { push, late, refresh, turnOn, beOnTime, viaSettings } = usePushState();
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void refresh();
    // Back from the phone's settings.
    return onReturn(() => void refresh());
  }, [refresh]);

  const run = (fn: () => Promise<unknown>) => async () => {
    setBusy(true);
    setNote('');
    try {
      await fn();
    } catch (e) {
      console.warn('notifications', (e as Error).message);
      setNote(tpush.error);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card testID="phone-rings" style={{ gap: space.md }}>
      <Eyebrow>{tpush.title}</Eyebrow>
      <Muted>{tna.rings}</Muted>
      {push === 'on' ? (
        <>
          <Muted style={{ color: c.success }}>{tpush.on}</Muted>
          <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
            <Button icon="notifications-outline" label={tpush.test} disabled={busy} onPress={run(async () => (await testPush(), setNote(tna.testSent)))} />
            <Button variant="soft" icon="notifications-off-outline" label={tpush.disable} disabled={busy} onPress={run(async () => (await disablePush(), await refresh()))} />
          </Row>
          {late ? (
            <>
              <Muted style={{ color: c.warn }}>{tna.late}</Muted>
              <Button icon="alarm-outline" label={tna.onTime} style={{ alignSelf: 'flex-start' }} onPress={run(beOnTime)} />
            </>
          ) : null}
        </>
      ) : push === 'blocked' ? (
        <>
          <Muted style={{ color: c.danger }}>{tna.blocked}</Muted>
          <Button icon="settings-outline" label={tna.openSettings} onPress={viaSettings} />
        </>
      ) : (
        <Button icon="notifications-outline" label={tpush.enable} disabled={busy || push === 'unknown'} onPress={run(turnOn)} />
      )}
      {note ? <Muted>{note}</Muted> : null}
      <Muted style={{ fontSize: 13 }}>{tna.ringsAhead}</Muted>
      <Muted style={{ fontSize: 13 }}>{tna.ringsWeb}</Muted>
    </Card>
  );
}
