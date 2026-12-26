import { type Href, router } from 'expo-router';
import { shareText } from '@/lib/share';
import { PersonChoice } from '@/components/People';
import { Checkbox } from '@/components/Tutors';
import { tfor } from '@/lib/forText';
import { leftOf } from '@/lib/leftText';
import { livePeople } from '@/lib/people';
import { usePeople } from '@/lib/peopleStore';
import type { Item } from '@/lib/predict';
import { useState } from 'react';
import { View } from 'react-native';
import { Chip } from '@/components/diabetes';
import { Body, Button, Card, goBack, Icon, Muted, PageHeader, Row, Screen, usePalette } from '@/components/ui';
import { space } from '@/constants/theme';
import { EMPTY_CARE } from '@/lib/care';
import { report, treatmentLine } from '@/lib/careFormat';
import { useCare, useCareReady, useHasDiabetes } from '@/lib/careStore';
import { tca } from '@/lib/careText';
import { tagp } from '@/lib/agpText';
import { tvi } from '@/lib/visitText';
import { useGlucoseEntries } from '@/lib/cgmStore';
import { formatGlucose, MIN_SHARE_READINGS, stats } from '@/lib/diabetes';
import { useDiabetes } from '@/lib/diabetesStore';
import { num, t } from '@/lib/i18n';
import { tsafety } from '@/lib/safetyText';
import { typeOf } from '@/lib/itemTypes';
import { useStore } from '@/lib/store';

const PERIODS = [14, 30, 90];

const send = (text: string) => shareText(tca.report, text);

/** What to show or send before an appointment: read it first, then share it. */
export default function Report() {
  const c = usePalette();
  const ready = useCareReady();
  const care = useCare((s) => s.care) ?? EMPTY_CARE;
  const tracks = useCare((s) => s.tracks);
  const items = useStore((s) => s.items);
  const diabetes = useHasDiabetes();
  const settings = useDiabetes((s) => s.settings);
  const glucose = useGlucoseEntries();
  const [days, setDays] = useState(30);
  const [notes, setNotes] = useState(false);
  const [copied, setCopied] = useState(false);
  // Whose summary (R081): the main person's, or someone looked after with their own treatments.
  const people = usePeople((s) => s.people);
  const [who, setWho] = useState('main');
  const owner = livePeople(people).find((p) => p.id === who);
  // Lines left out of what is sent, and "what's left" added to each.
  const [off, setOff] = useState<string[]>([]);
  const [left, setLeft] = useState(false);
  const entries = useDiabetes((s) => s.entries);
  const moves = useStore((s) => s.moves);
  if (!ready) return null;

  const now = Date.now();
  const mine = items.filter((i) => ['medication', 'insulin'].includes(typeOf(i)) && (owner ? i.for?.id === owner.id : !i.for));
  const lineOf = (i: Item) => (left ? `${treatmentLine(i)} (${leftOf(i, entries, moves, now)})` : treatmentLine(i));
  // The glucose and check-in parts are the main person's only.
  const g = diabetes && !owner ? stats(glucose, days, settings, new Date()) : null;
  const text = report({
    care: owner ? { ...EMPTY_CARE, conditions: owner.kind === 'pet' ? [] : (owner.conditions ?? []) } : care,
    tracks: owner ? [] : tracks,
    days,
    now,
    notes: notes && !owner,
    who: owner ? tfor.forOf(owner.name) : undefined,
    treatments: mine.filter((i) => !off.includes(i.id)).map(lineOf),
    glucose: g?.count
      ? [
          `${t.average} ${num(formatGlucose(g.avg!, settings.unit))} ${settings.unit}`,
          `${t.gmi} ${g.gmi === undefined ? tsafety.notEnough : `${num(g.gmi.toFixed(1))} %`}`,
          g.count < MIN_SHARE_READINGS
            ? tsafety.inRangeOf(Math.round((g.inRange * g.count) / 100), g.count)
            : `${t.inRange} ${g.inRange} %, ${t.below.toLowerCase()} ${g.below} %, ${t.above.toLowerCase()} ${g.above} % (${tsafety.basis(g.count, g.days)})`,
        ]
      : undefined,
  });

  return (
    <Screen>
      <PageHeader title={tca.report} onClose={() => goBack('/follow' as Href)} />
      <PersonChoice value={owner ? who : 'main'} onChange={(k) => { setWho(k); setOff([]); setCopied(false); }} label={tfor.whoseReport} />
      <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
        {PERIODS.map((p) => (
          <Chip key={p} label={tca.period(p)} on={p === days} onPress={() => { setDays(p); setCopied(false); }} />
        ))}
        {mine.length ? <Chip label={tfor.left} on={left} onPress={() => { setLeft(!left); setCopied(false); }} /> : null}
        {!owner && tracks.some((x) => x.kind === 'check' && x.note) ? <Chip label={tca.reportNotes} on={notes} onPress={() => { setNotes(!notes); setCopied(false); }} /> : null}
      </Row>
      {mine.length ? (
        <View testID="report-lines" role="group" aria-label={tfor.lines} style={{ gap: space.xs }}>
          <Muted>{tfor.lines}</Muted>
          {mine.map((i) => (
            <Checkbox key={i.id} label={lineOf(i)} on={!off.includes(i.id)} onChange={(on) => { setOff(on ? off.filter((x) => x !== i.id) : [...off, i.id]); setCopied(false); }} />
          ))}
        </View>
      ) : null}
      {diabetes && !owner ? <Button variant="soft" icon="pulse-outline" label={tagp.open} onPress={() => router.push('/glucose-report' as Href)} /> : null}
      <Button icon="share-outline" label={tca.send} onPress={() => void send(text).then(setCopied, () => setCopied(false))} />
      <Button variant="ghost" icon="medkit-outline" label={tvi.all} onPress={() => router.push('/visits' as Href)} />
      {copied ? (
        <Row>
          <Icon name="checkmark" size={18} color={c.warm} />
          <Muted>{tca.copied}</Muted>
        </Row>
      ) : null}
      <Card testID="report">
        <Body selectable style={{ fontSize: 15, lineHeight: 23 }}>{text}</Body>
      </Card>
    </Screen>
  );
}
