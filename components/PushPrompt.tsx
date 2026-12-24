import { type Href, router } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Body, Button, Card, Muted, Row } from '@/components/ui';
import { runExport } from '@/components/Reminders';
import { space } from '@/constants/theme';
import { useSignedIn } from '@/lib/account';
import { t, tmenu, tpush } from '@/lib/i18n';
import { usePushState } from '@/lib/pushState';
import { hasAt, isRoutine, type Resolved } from '@/lib/reminders';
import { useReminders } from '@/lib/remindersStore';
import { ConsentFirst } from '@/components/Consent';
import { tco } from '@/lib/consentText';
import { useOnline } from '@/lib/sync';

/**
 * Without an account nothing rings (notifications go through the server): said
 * wherever a reminder is made or listed, with the two ways out. Nothing when signed in.
 * `list`: saved reminders, offered to the phone's calendar. `step`: a goal step,
 * which the calendar file doesn't carry.
 */
export function NoRing({ list, many, step }: { list?: Resolved[]; many?: boolean; step?: boolean }) {
  if (useSignedIn()) return null;
  return (
    <Card testID="no-ring" style={{ gap: space.sm }}>
      <Body>{many ? tpush.guestMany : tpush.guestOne}</Body>
      <Muted>{step ? tpush.guestStep : many ? tpush.guestManyWhy : tpush.guestWhy}</Muted>
      <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
        <Button compact icon="log-in-outline" label={tmenu.signIn} onPress={() => router.push('/settings/account' as Href)} />
        {list?.length ? <Button compact variant="soft" icon="calendar-outline" label={t.addToCalendar} onPress={() => runExport(list)} /> : null}
      </Row>
    </Card>
  );
}

/**
 * Notifications are off on this device (new phone, app added again to the home screen) while
 * something here needs them: turn them on in one tap. Nothing when they are on or can't be;
 * without an account, `NoRing` instead (never where it may be put off).
 * `later`: may be put off ("Not now"), for a place seen every day.
 * `bare`: inside another card, for someone known to be signed in, about the reminders of someone else.
 * Their own reminders only ring once stored online: without that agreement, the way to it comes first,
 * even with notifications on (for the people they follow).
 */
export function PushPrompt({ text, later, bare }: { text: string; later?: boolean; bare?: boolean }) {
  const { push, until, refresh, turnOn, snooze } = usePushState();
  const online = useOnline();
  const guest = !useSignedIn();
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
  if (guest && !bare && !later) return <NoRing />;
  const local = !bare && online === 'local';
  if ((!bare && online === 'off') || push === 'unknown' || (push === 'on' && !local)) return null;
  if (later && (until === undefined || until > Date.now())) return null;
  if (local)
    return (
      <Card testID="push-prompt" style={{ gap: space.sm }}>
        <ConsentFirst text={tco.needPush} />
        {later ? <Button compact variant="ghost" label={tpush.notNow} onPress={snooze} style={{ alignSelf: 'flex-start' }} /> : null}
      </Card>
    );
  const Box = bare ? View : Card;
  return (
    <Box testID="push-prompt" style={{ gap: space.sm }}>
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
    </Box>
  );
}

/** Today: only once there is a reminder that would ring. */
export function TodayPushPrompt() {
  const rings = useReminders((s) => s.reminders.some((r) => r.enabled && (isRoutine(r) || hasAt(r))));
  return rings ? <PushPrompt text={tpush.offToday} later /> : null;
}
