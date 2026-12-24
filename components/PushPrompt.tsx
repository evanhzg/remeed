import { type Href, router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Platform, View } from 'react-native';
import { Body, Button, Card, Muted, Row } from '@/components/ui';
import { runExport } from '@/components/Reminders';
import { space } from '@/constants/theme';
import { useSignedIn } from '@/lib/account';
import { t, tmenu, tpush } from '@/lib/i18n';
import { usePushState } from '@/lib/pushState';
import { noRingWays } from '@/lib/noRing';
import { exportable, hasAt, isRoutine, type Resolved } from '@/lib/reminders';
import { useReminders } from '@/lib/remindersStore';
import { ConsentFirst } from '@/components/Consent';
import { tco } from '@/lib/consentText';
import { useOnline } from '@/lib/sync';

/**
 * Without an account nothing rings (notifications go through the server): said
 * wherever a reminder is made or listed, with the ways out. Nothing when signed in.
 * `list`: saved reminders, offered to the phone's calendar if it can take any.
 * `step`: a goal step, which the calendar file doesn't carry; the line under its
 * switch already says it will not ring.
 */
export function NoRing({ list, many, step }: { list?: Resolved[]; many?: boolean; step?: boolean }) {
  if (useSignedIn()) return null;
  const ways = noRingWays({ native: Platform.OS !== 'web', saved: !!list, many, step });
  const forCalendar = exportable(list ?? []);
  return (
    <Card testID="no-ring" style={{ gap: space.sm }}>
      {step ? null : <Body>{many ? tpush.guestMany : tpush.guestOne}</Body>}
      <Muted>{tpush[ways.why]}</Muted>
      <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
        {ways.signIn ? <Button compact icon="log-in-outline" label={tmenu.signIn} onPress={() => router.push('/settings/account' as Href)} /> : null}
        {forCalendar.length ? <Button compact variant="soft" icon="calendar-outline" label={t.addToCalendar} onPress={() => runExport(forCalendar)} /> : null}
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
export function PushPrompt({ text, later, bare, list, many }: { text: string; later?: boolean; bare?: boolean; list?: Resolved[]; many?: boolean }) {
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
  if (guest && !bare && !later) return <NoRing list={list} many={many} />;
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
