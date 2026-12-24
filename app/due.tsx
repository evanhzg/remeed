import { type Href, router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { ItemIcon } from '@/components/ItemIcon';
import { PushPrompt } from '@/components/PushPrompt';
import { markDone, reminderIcon, reminderTitle } from '@/components/Reminders';
import { Body, Button, Card, Display, Eyebrow, Muted, PageHeader, Row, Screen, usePalette } from '@/components/ui';
import { radius, space } from '@/constants/theme';
import { useSignedIn } from '@/lib/account';
import { useDiabetes } from '@/lib/diabetesStore';
import { dayKey } from '@/lib/diabetes';
import { t, tpush } from '@/lib/i18n';
import { alertAt, LATER, notThisTime, openRing, ringLater, scopeOf, skipped } from '@/lib/insist';
import { tin } from '@/lib/insistText';
import { myCircle, useMe } from '@/lib/circleApi';
import { type Reminder, resolve } from '@/lib/reminders';
import type { Entry } from '@/lib/diabetes';
import { tdose } from '@/lib/doseText';
import { useReminders } from '@/lib/remindersStore';
import { useStore } from '@/lib/store';
import { syncNow, useSync } from '@/lib/sync';
import { useToast } from '@/lib/toast';
import { usePump } from '@/lib/usePump';

const close = () => (router.canGoBack() ? router.back() : router.replace('/' as Href));

/** Why there is nothing to answer. "Already done" only when it was. */
function nothingWaiting(r: Reminder, now: number, entries: Entry[]): string {
  if (skipped(r, dayKey(new Date(now)))) return tdose.notThisTime;
  const shown = resolve(r, { now, entries });
  return shown.state === 'done' && !shown.skipped ? tin.answered : tdose.nothing;
}

/** Opened by a reminder that rings: done, later, or not this time. */
export default function Due() {
  const c = usePalette();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const r = useReminders((s) => s.reminders.find((x) => x.id === id));
  const items = useStore((s) => s.items);
  const entries = useDiabetes((s) => s.entries);
  const pump = usePump();
  const signedIn = useSync((s) => s.status !== 'off');
  // Without an account, `PushPrompt` below says it, with its own way out.
  const account = useSignedIn();

  // The names of those told if it stays undone (only the ones still in the circle).
  const me = useMe();
  const meId = me?.id;
  const chosen = r?.alert?.join();
  const [told, setTold] = useState<string[]>([]);
  useEffect(() => {
    if (!meId || !chosen || !r) return;
    let alive = true;
    myCircle(meId).then((p) => alive && setTold(p.filter((x) => chosen.split(',').includes(x.member_id) && x.scopes.includes(scopeOf(r))).map((x) => x.name || '?')), () => undefined);
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [meId, chosen, r?.kind]);

  const now = Date.now();
  const o = r ? openRing(r, now, entries) : null;
  if (!r || !o) {
    return (
      <Screen>
        <PageHeader title={tin.heading} onClose={close} />
        <Card style={{ gap: space.md }}>
          <Body testID="due-none">{r ? nothingWaiting(r, now, entries) : tin.gone}</Body>
          <Button icon="sunny-outline" label={tin.back} onPress={() => router.replace('/' as Href)} />
        </Card>
      </Screen>
    );
  }

  const tellAt = alertAt(r, o);
  const late = o.day !== dayKey(new Date(now));
  const hm = new Date(o.at).toTimeString().slice(0, 5);
  const shown = resolve(r, { now: o.at, items, entries, pump });
  const { update } = useReminders.getState();
  const answer = (patch: ReturnType<typeof notThisTime>) => {
    update(r.id, patch);
    // The server rings it: it must know before this screen is put away.
    void syncNow();
  };
  const done = () => {
    // Past midnight it answers yesterday's ring, not tonight's.
    if (r.kind === 'basal') return router.replace(`/log?insulin=basal${late ? `&for=${o.day}` : ''}` as Href);
    if (r.kind === 'check') return router.replace('/log' as Href);
    close();
    markDone(r, late ? o.at : undefined);
    void syncNow();
  };

  return (
    <Screen>
      <PageHeader title={tin.heading} onClose={close} />
      <Card testID="due" style={{ gap: space.lg }}>
        <Row style={{ gap: space.md }}>
          <View style={{ width: 52, height: 52, borderRadius: radius.pill, backgroundColor: c.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
            <ItemIcon name={reminderIcon(r)} size={26} color={c.accentText} />
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <Display style={{ fontSize: 24, lineHeight: 30 }}>{reminderTitle({ ...shown, state: 'done' })}</Display>
            <Muted>{late ? tin.yesterday(hm) : tin.due(hm)}</Muted>
          </View>
        </Row>
        <Button icon="checkmark" label={r.kind === 'basal' ? tin.logDose : r.kind === 'check' ? tin.logGlucose : t.markDone} onPress={done} />
        {tellAt !== null && told.length ? (
          <Muted testID="will-tell" style={{ fontSize: 13 }}>
            {tin.willTell(told.join(', '), new Date(tellAt).toTimeString().slice(0, 5))}
          </Muted>
        ) : null}
      </Card>

      <Card style={{ gap: space.md }}>
        <Eyebrow>{tin.late}</Eyebrow>
        <Row style={{ gap: space.sm }}>
          {LATER.map((m) => (
            <Button
              key={m}
              variant="soft"
              label={tin.minutes(m)}
              style={{ flex: 1 }}
              onPress={() => {
                const at = new Date(now + m * 60_000);
                answer(ringLater(o, m, now));
                useToast.getState().show({ text: tin.ringsAt(`${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}`), action: tin.undo, onUndo: () => answer({ later: r.later }) });
                close();
              }}
            />
          ))}
        </Row>
        {!signedIn && account ? (
          <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
            <Muted style={{ fontSize: 13, flexShrink: 1 }}>{tin.noPush}</Muted>
            <Button compact variant="ghost" label={tin.turnOn} onPress={() => router.push('/settings/push' as Href)} />
          </Row>
        ) : null}
      </Card>

      <PushPrompt text={tpush.offReminder} />

      <View style={{ gap: space.xs, alignItems: 'center' }}>
        <Button
          variant="ghost"
          label={tin.skip}
          onPress={() => {
            answer(notThisTime(o));
            useToast.getState().show({ text: tin.skippedToast, action: tin.undo, onUndo: () => answer({ later: r.later }) });
            close();
          }}
        />
        <Muted style={{ fontSize: 13, textAlign: 'center' }}>{tin.skipHint}</Muted>
      </View>
    </Screen>
  );
}
