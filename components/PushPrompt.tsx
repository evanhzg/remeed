import { useEffect, useState } from 'react';
import { Body, Button, Card, Muted, Row } from '@/components/ui';
import { space } from '@/constants/theme';
import { tpush } from '@/lib/i18n';
import { usePushState } from '@/lib/pushState';
import { hasAt, isRoutine } from '@/lib/reminders';
import { useReminders } from '@/lib/remindersStore';
import { useSync } from '@/lib/sync';

/**
 * Notifications are off on this device (new phone, app added again to the home screen) while
 * something here needs them: turn them on in one tap. Nothing when they are on, can't be, or signed out.
 * `later`: may be put off ("Not now"), for a place seen every day.
 */
export function PushPrompt({ text, later }: { text: string; later?: boolean }) {
  const { push, until, refresh, turnOn, snooze } = usePushState();
  const signedIn = useSync((s) => s.status !== 'off');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    void refresh();
    // Back from the phone's settings, where they may have been allowed.
    const seen = () => document.visibilityState === 'visible' && void refresh();
    if (typeof document === 'undefined') return;
    document.addEventListener('visibilitychange', seen);
    return () => document.removeEventListener('visibilitychange', seen);
  }, [refresh]);
  if (!signedIn || push === 'unknown' || push === 'on') return null;
  if (later && (until === undefined || until > Date.now())) return null;
  return (
    <Card testID="push-prompt" style={{ gap: space.sm }}>
      <Body>{tpush.offHere}</Body>
      <Muted>{push === 'blocked' ? tpush.denied : text}</Muted>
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
        {later ? <Button compact variant="ghost" label={tpush.notNow} onPress={snooze} /> : null}
      </Row>
    </Card>
  );
}

/** Today: only once there is a reminder that would ring. */
export function TodayPushPrompt() {
  const rings = useReminders((s) => s.reminders.some((r) => r.enabled && (isRoutine(r) || hasAt(r))));
  return rings ? <PushPrompt text={tpush.offToday} later /> : null;
}
