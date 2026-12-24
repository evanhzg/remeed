import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Body, Button, Card, Muted, Row } from '@/components/ui';
import { space } from '@/constants/theme';
import { tpush } from '@/lib/i18n';
import { pushSupport } from '@/lib/push';
import { usePushState } from '@/lib/pushState';
import { tna } from '@/lib/nativeText';
import { hasAt, isRoutine } from '@/lib/reminders';
import { useReminders } from '@/lib/remindersStore';
import { ConsentFirst } from '@/components/Consent';
import { tco } from '@/lib/consentText';
import { useOnline } from '@/lib/sync';
import { onReturn } from '@/lib/lifecycle';

/**
 * Notifications are off on this device (new phone, app added again to the home screen) while
 * something here needs them: turn them on in one tap. Nothing when they are on, can't be, or signed out.
 * `later`: may be put off ("Not now"), for a place seen every day.
 * `bare`: inside another card, for someone known to be signed in, about the reminders of someone else.
 * Their own reminders only ring once stored online: without that agreement, the way to it comes first,
 * even with notifications on (for the people they follow).
 */
export function PushPrompt({ text, later, bare }: { text: string; later?: boolean; bare?: boolean }) {
  const { push, late, until, refresh, turnOn, beOnTime, viaSettings, snooze } = usePushState();
  const online = useOnline();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    void refresh();
    // Back from the phone's settings, where they may have been allowed.
    return onReturn(() => void refresh());
  }, [refresh]);
  // The app rings one's own reminders by itself, with no account; about other people it gets nothing (lib/push.native.ts).
  const phone = pushSupport() === 'phone';
  if (phone && bare) return null;
  const local = !phone && !bare && online === 'local';
  if ((!phone && !bare && online === 'off') || push === 'unknown' || (push === 'on' && !local && !late)) return null;
  if (later && (until === undefined || until > Date.now())) return null;
  if (local)
    return (
      <Card testID="push-prompt" style={{ gap: space.sm }}>
        <ConsentFirst text={tco.needPush} />
        {later ? <Button compact variant="ghost" label={tpush.notNow} onPress={snooze} style={{ alignSelf: 'flex-start' }} /> : null}
      </Card>
    );
  if (push === 'on')
    return (
      <Card testID="push-late" style={{ gap: space.sm }}>
        <Muted>{tna.late}</Muted>
        <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
          <Button compact icon="alarm-outline" label={tna.onTime} onPress={() => void beOnTime().catch(() => undefined)} />
          {later ? <Button compact variant="ghost" label={tpush.notNow} onPress={snooze} /> : null}
        </Row>
      </Card>
    );
  const Box = bare ? View : Card;
  return (
    <Box testID="push-prompt" style={{ gap: space.sm }}>
      <Body>{tpush.offHere}</Body>
      <Muted>{push === 'blocked' ? (phone ? tna.blocked : tpush.denied) : text}</Muted>
      {failed ? <Muted role="alert">{tpush.error}</Muted> : null}
      <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
        {push === 'off' ? (
          <Button
            compact
            icon="notifications-outline"
            label={tpush.enable}
            disabled={busy}
            onPress={() => {
              setBusy(true);
              setFailed(false);
              turnOn()
                .catch(() => setFailed(true))
                .finally(() => setBusy(false));
            }}
          />
        ) : null}
        {phone && push === 'blocked' ? <Button compact icon="settings-outline" label={tna.openSettings} onPress={viaSettings} /> : null}
        {later ? <Button compact variant="ghost" label={tpush.notNow} onPress={snooze} /> : null}
      </Row>
    </Box>
  );
}

/** Today: only once there is a reminder that would ring. */
export function TodayPushPrompt() {
  const rings = useReminders((s) => s.reminders.some((r) => r.enabled && (isRoutine(r) || hasAt(r))));
  return rings ? <PushPrompt text={tpush.offToday} later /> : null;
}
