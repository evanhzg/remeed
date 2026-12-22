import { type Href, router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { Chip, useNow } from '@/components/diabetes';
import { PushPrompt } from '@/components/PushPrompt';
import { Body, Button, Card, Eyebrow, Field, goBack, Muted, PageHeader, Row, Screen } from '@/components/ui';
import { space } from '@/constants/theme';
import { useHasDiabetes } from '@/lib/careStore';
import { tpush } from '@/lib/i18n';
import { dayOf } from '@/lib/itemTypes';
import { EVERY_HOURS, sickPlan, sickTimes } from '@/lib/modes';
import { useModes } from '@/lib/modesStore';
import { tmo } from '@/lib/modesText';
import { useReminders } from '@/lib/remindersStore';

const PRESET = 'sick:';

/** The check reminders of a sick day: put in place for `every` hours, or all taken away. */
export function setSickReminders(every: number | null) {
  const r = useReminders.getState();
  for (const x of r.reminders.filter((x) => x.preset?.startsWith(PRESET))) r.remove(x.id);
  if (!every) return;
  // The circle may see reminders: the title says nothing about being ill.
  for (const { time, day } of sickPlan(every, Date.now())) r.add({ kind: 'custom', title: tmo.checkTitle, time, everyDays: 1, nextDue: day, enabled: true, preset: `${PRESET}${time}` });
}

/** Sick-day mode: more checks while ill, a checklist, and the person's own plan. Never a dose. */
export default function Sick() {
  const diabetes = useHasDiabetes();
  const sick = useModes((s) => s.modes?.sick);
  const [every, setEvery] = useState(sick?.every ?? 3);
  const [plan, setPlan] = useState(() => useModes.getState().modes?.plan ?? '');
  const [saved, setSaved] = useState(false);
  const now = useNow(30_000).getTime();
  const plans = sickPlan(every, now);
  const next = plans.find((p) => p.day === dayOf(now)) ?? plans[0];
  const start = (n: number) => {
    useModes.getState().setSick({ since: sick?.since ?? dayOf(Date.now()), every: n });
    setSickReminders(n);
  };
  return (
    <Screen>
      <PageHeader title={tmo.sick} onClose={() => goBack('/' as Href)} />
      <Body>{tmo.sickIntro}</Body>
      <Card testID="sick-mode" style={{ gap: space.md }}>
        {sick ? <Eyebrow>{tmo.sickSince(sick.since)}</Eyebrow> : null}
        <View style={{ gap: space.sm }}>
          <Body>{tmo.every}</Body>
          <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
            {EVERY_HOURS.map((n) => (
              <Chip key={n} label={tmo.hours(n)} on={every === n} onPress={() => (setEvery(n), sick && start(n))} />
            ))}
          </Row>
          <Muted style={{ fontSize: 13 }}>{`${tmo.times(sickTimes(every).join(', '))} ${tmo.next(next.time, next.day !== dayOf(now))}`}</Muted>
        </View>
        {sick ? (
          <Button
            variant="soft"
            icon="checkmark-circle-outline"
            label={tmo.sickStop}
            onPress={() => {
              useModes.getState().setSick(undefined);
              setSickReminders(null);
            }}
          />
        ) : (
          <Button icon="thermometer-outline" label={tmo.sickStart} onPress={() => start(every)} />
        )}
      </Card>
      {sick ? <PushPrompt text={tpush.offSick} /> : null}
      <Card style={{ gap: space.xs }}>
        <Eyebrow>{tmo.checklist}</Eyebrow>
        {(diabetes ? tmo.checks : tmo.checksOther).map((c) => (
          <Body key={c}>{`· ${c}`}</Body>
        ))}
      </Card>
      <Card testID="sick-plan" style={{ gap: space.sm }}>
        <Eyebrow>{tmo.plan}</Eyebrow>
        <Muted style={{ fontSize: 13 }}>{tmo.planHint}</Muted>
        <Field label={tmo.plan} value={plan} onChangeText={(v) => (setPlan(v), setSaved(false))} placeholder={tmo.planPh} multiline maxLength={2000} />
        <Row style={{ gap: space.sm, alignItems: 'center' }}>
          <Button
            compact
            variant="soft"
            label={tmo.savePlan}
            onPress={() => {
              useModes.getState().setPlan(plan);
              setSaved(true);
            }}
          />
          {saved ? <Muted>{tmo.saved}</Muted> : null}
        </Row>
      </Card>
      <Button variant="ghost" icon="medkit-outline" label={tmo.emergency} onPress={() => router.push('/emergency' as Href)} />
    </Screen>
  );
}
