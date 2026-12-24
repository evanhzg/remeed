import { type Href, router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { dropped } from '@/components/Drop';
import { callNumber } from '@/components/CrisisLines';
import { Chip, useNow } from '@/components/diabetes';
import { Fold, FoldCard } from '@/components/Flow';
import { PushPrompt } from '@/components/PushPrompt';
import { CheckForm, CheckList } from '@/components/SickCheck';
import { Body, Button, Card, Eyebrow, Field, goBack, H2, Muted, PageHeader, Row, Screen } from '@/components/ui';
import { space } from '@/constants/theme';
import { telOf } from '@/lib/care';
import { useDiabetes } from '@/lib/diabetesStore';
import { useEmergency } from '@/lib/emergencyStore';
import { tpush } from '@/lib/i18n';
import { dayOf } from '@/lib/itemTypes';
import { dayNumber, EVERY_HOURS, nextCheck, type PastSick, sickPlan, sickTimes } from '@/lib/modes';
import { useModes } from '@/lib/modesStore';
import { pastRange, sickSummary, sinceName, tmo } from '@/lib/modesText';
import { useReminders, useResolvedReminders } from '@/lib/remindersStore';
import { useToast } from '@/lib/toast';

const PRESET = 'sick:';

/** The check reminders of a sick day: put in place for `every` hours, or all taken away. */
export function setSickReminders(every: number | null) {
  const r = useReminders.getState();
  for (const x of r.reminders.filter((x) => x.preset?.startsWith(PRESET))) r.remove(x.id);
  if (!every) return;
  // The circle may see reminders: the title says nothing about being ill.
  for (const { time, day } of sickPlan(every, Date.now())) r.add({ kind: 'custom', title: tmo.checkTitle, time, everyDays: 1, nextDue: day, enabled: true, preset: `${PRESET}${time}` });
}

/** The interval, folded into one line until it is to be changed. */
function Every({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <View style={{ gap: space.sm }}>
      <Button compact variant="ghost" label={tmo.everyLine(value)} aria-expanded={open} onPress={() => setOpen(!open)} style={{ alignSelf: 'center' }} />
      {open ? (
        <>
          <Body>{tmo.every}</Body>
          <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
            {EVERY_HOURS.map((n) => (
              <Chip key={n} label={tmo.hours(n)} on={value === n} onPress={() => onChange(n)} />
            ))}
          </Row>
          <Muted style={{ fontSize: 13 }}>{tmo.times(sickTimes(value).join(', '))}</Muted>
        </>
      ) : null}
    </View>
  );
}

/** The person's own plan: read at a glance, opened to be changed. */
function Plan() {
  const plan = useModes((s) => s.modes?.plan);
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <Card testID="sick-plan" style={{ gap: space.sm }}>
      <Eyebrow>{tmo.plan}</Eyebrow>
      {draft !== null ? (
        <>
          <Muted style={{ fontSize: 13 }}>{tmo.planHint}</Muted>
          <Field label={tmo.plan} value={draft} onChangeText={setDraft} placeholder={tmo.planPh} multiline maxLength={2000} />
          <Button
            compact
            variant="soft"
            label={tmo.savePlan}
            onPress={() => {
              useModes.getState().setPlan(draft);
              setDraft(null);
            }}
            style={{ alignSelf: 'flex-start' }}
          />
        </>
      ) : (
        <>
          {plan ? <Body>{plan}</Body> : <Muted>{tmo.planHint}</Muted>}
          <Button compact variant="soft" icon="create-outline" label={plan ? tmo.editPlan : tmo.writePlan} onPress={() => setDraft(plan ?? '')} style={{ alignSelf: 'flex-start' }} />
        </>
      )}
    </Card>
  );
}

/** The people of the emergency card, one tap to call, and the card itself. */
function Call() {
  const people = useEmergency((s) => s.card?.people);
  return (
    <View style={{ gap: space.sm }}>
      {(people ?? []).map((p, i) => {
        const tel = telOf(p.phone);
        return tel ? <Button key={i} variant="outline" icon="call-outline" label={tmo.call(p.name || tel)} onPress={() => callNumber(tel)} /> : null;
      })}
      <Button variant="ghost" icon="medkit-outline" label={tmo.emergency} onPress={() => router.push('/emergency' as Href)} />
    </View>
  );
}

function PastDay({ sick }: { sick: PastSick }) {
  const unit = useDiabetes((s) => s.settings.unit);
  const [copied, setCopied] = useState(false);
  // Without a clipboard, the text is shown to be selected.
  const [shown, setShown] = useState(false);
  const copy = () => {
    const done = navigator.clipboard?.writeText(sickSummary(sick, unit));
    if (!done) return setShown(true);
    done.then(() => setCopied(true), () => setShown(true));
  };
  return (
    <View style={{ gap: space.xs }}>
      <Body>{pastRange(sick)}</Body>
      <Muted style={{ fontSize: 13 }}>{tmo.checkCount(sick.checks.length)}</Muted>
      {shown ? <Body selectable>{sickSummary(sick, unit)}</Body> : null}
      <Button compact variant="soft" icon={copied ? 'checkmark' : 'copy-outline'} label={copied ? tmo.copied : tmo.copy} onPress={copy} style={{ alignSelf: 'flex-start' }} />
    </View>
  );
}

function Past() {
  const past = useModes((s) => s.modes?.past);
  if (!past?.length) return null;
  return (
    <FoldCard testID="sick-past" title={tmo.past} hint={tmo.pastCount(past.length)}>
      <Fold items={[...past].reverse()} first={3}>{(p, i) => <PastDay key={`${p.from}-${past.length - i}`} sick={p} />}</Fold>
    </FoldCard>
  );
}

function stop() {
  const every = useModes.getState().modes?.sick?.every;
  const undo = useModes.getState().stopSick();
  if (!undo || !every) return;
  setSickReminders(null);
  useToast.getState().show({ text: tmo.stopped, action: tmo.undo, onUndo: () => void (undo() && setSickReminders(every)) });
}

export default dropped(Sick);

/** Sick-day mode: more checks while ill, what was noted, and the person's own plan. Never a dose. */
function Sick() {
  const sick = useModes((s) => s.modes?.sick);
  const checkReminders = useResolvedReminders().filter((r) => r.preset?.startsWith(PRESET));
  const [pick, setPick] = useState(3);
  const now = useNow(30_000).getTime();
  const start = (every: number) => {
    useModes.getState().setSick({ since: useModes.getState().modes?.sick?.since ?? dayOf(Date.now()), every });
    setSickReminders(every);
  };
  const header = <PageHeader title={tmo.sick} onClose={() => goBack('/' as Href)} />;

  if (!sick) {
    return (
      <Screen>
        {header}
        <View testID="sick-mode" style={{ gap: space.sm }}>
          <Body>{tmo.sickIntro}</Body>
          <Button icon="thermometer-outline" label={tmo.sickStart} onPress={() => start(pick)} />
          <Every value={pick} onChange={setPick} />
        </View>
        <Plan />
        <Past />
        <Button variant="ghost" icon="medkit-outline" label={tmo.emergency} onPress={() => router.push('/emergency' as Href)} />
      </Screen>
    );
  }

  const today = dayOf(now);
  const next = nextCheck(sick.every, now);
  return (
    <Screen>
      {header}
      <View testID="sick-mode" style={{ gap: space.xs }}>
        <H2>{tmo.dayLine(dayNumber(sick.since, today), sinceName(sick.since, today))}</H2>
        <Body>{tmo.next(next.time, next.tomorrow)}</Body>
        <Every value={sick.every} onChange={start} />
      </View>
      <PushPrompt text={tpush.offSick} list={checkReminders} many />
      <CheckForm />
      <CheckList checks={sick.checks ?? []} />
      <Plan />
      <Call />
      <Past />
      <Button variant="soft" icon="checkmark-circle-outline" label={tmo.sickStop} onPress={stop} />
    </Screen>
  );
}
