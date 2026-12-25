import { type Href, router } from 'expo-router';
import { useState } from 'react';
import { Platform, Share } from 'react-native';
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

async function send(text: string): Promise<boolean> {
  if (Platform.OS !== 'web') {
    await Share.share({ message: text });
    return false;
  }
  if (navigator.share) {
    try {
      await navigator.share({ title: tca.report, text });
      return false;
    } catch (e) {
      if ((e as Error).name === 'AbortError') return false;
    }
  }
  await navigator.clipboard?.writeText(text);
  return !!navigator.clipboard;
}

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
  if (!ready) return null;

  const g = diabetes ? stats(glucose, days, settings, new Date()) : null;
  const text = report({
    care,
    tracks,
    days,
    now: Date.now(),
    notes,
    treatments: items.filter((i) => ['medication', 'insulin'].includes(typeOf(i))).map(treatmentLine),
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
      <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
        {PERIODS.map((p) => (
          <Chip key={p} label={tca.period(p)} on={p === days} onPress={() => { setDays(p); setCopied(false); }} />
        ))}
        {tracks.some((x) => x.kind === 'check' && x.note) ? <Chip label={tca.reportNotes} on={notes} onPress={() => { setNotes(!notes); setCopied(false); }} /> : null}
      </Row>
      {diabetes ? <Button variant="soft" icon="pulse-outline" label={tagp.open} onPress={() => router.push('/glucose-report' as Href)} /> : null}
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
