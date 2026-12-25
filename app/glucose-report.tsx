import { Explain } from '@/components/Explain';
import { type Href } from 'expo-router';
import { useMemo, useState } from 'react';
import { Platform, View } from 'react-native';
import { AgpChart } from '@/components/AgpChart';
import { Chip, rangeColor } from '@/components/diabetes';
import { Body, Button, Card, Display, Empty, Eyebrow, Field, goBack, Mono, Muted, PageHeader, Row, Screen, usePalette } from '@/components/ui';
import { radius, space } from '@/constants/theme';
import { agp, RANGES, runs, wholePercents } from '@/lib/agp';
import { agpPdf, basisOf, figures, limits, periodOf, rangeValue } from '@/lib/agpPdf';
import { tagp } from '@/lib/agpText';
import { saveFile } from '@/lib/backup';
import { treatmentLine } from '@/lib/careFormat';
import { useGlucoseEntries } from '@/lib/cgmStore';
import { dayKey, type Range } from '@/lib/diabetes';
import { useDiabetes, useDiabetesReady } from '@/lib/diabetesStore';
import { t } from '@/lib/i18n';
import { tsafety } from '@/lib/safetyText';
import { typeOf } from '@/lib/itemTypes';
import { useStore } from '@/lib/store';

/** The phone keeps 30 days of sensor readings. */
const PERIODS = [7, 14, 30];

/** The glucose report a doctor knows: look at it first, then get its PDF. Made on the phone, sent nowhere. */
export default function GlucoseReport() {
  const c = usePalette();
  const ready = useDiabetesReady();
  const { unit } = useDiabetes((s) => s.settings);
  const entries = useGlucoseEntries();
  const items = useStore((s) => s.items);
  const [days, setDays] = useState(14);
  const [name, setName] = useState('');
  const [failed, setFailed] = useState(false);
  const [now] = useState(() => Date.now());
  const a = useMemo(() => agp(entries, days, unit, now), [entries, days, unit, now]);
  if (!ready) return null;

  const get = async () => {
    if (!a) return;
    setFailed(false);
    try {
      const treatments = items.filter((i) => ['medication', 'insulin'].includes(typeOf(i))).map(treatmentLine);
      const pdf = agpPdf({ agp: a, unit, now, name: name.trim(), treatments });
      await saveFile(new File([pdf], `${tagp.file}-${dayKey(new Date(now))}.pdf`, { type: 'application/pdf' }));
    } catch (e) {
      // The share sheet closed without a choice is not a failure.
      if ((e as Error).name !== 'AbortError') setFailed(true);
    }
  };
  const whole = a ? wholePercents(a.ranges) : null;
  // Highs in one colour, lows in another: at the two ends of the bar, the same red would read as one thing.
  const color = (r: Range) => rangeColor(c, r === 'veryHigh' ? 'high' : r);
  return (
    <Screen>
      <PageHeader title={tagp.title} onClose={() => goBack('/follow' as Href)} />
      <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
        {PERIODS.map((p) => (
          <Chip key={p} label={t.days(p)} on={p === days} onPress={() => setDays(p)} />
        ))}
      </Row>
      {!a || !whole ? (
        <Empty icon="pulse-outline" title={tagp.none} hint={tagp.noneHint} />
      ) : (
        <>
          <Muted>{periodOf(a, now)}</Muted>
          {a.partial ? <Muted testID="agp-partial">{a.source === 'manual' ? tagp.manual : tagp.partial}</Muted> : null}
          <Card testID="agp-figures" style={{ gap: space.sm }}>
            <Eyebrow>{tagp.figures}</Eyebrow>
            {figures(a, unit).map(([label, value, id]) => (
              <Row key={label} style={{ justifyContent: 'space-between', gap: space.sm }}>
                <View style={{ flex: 1, alignItems: 'flex-start' }}>
                  <Explain id={id}>
                    <Body>{label}</Body>
                  </Explain>
                </View>
                <Display style={{ fontSize: 17 }}>{value}</Display>
              </Row>
            ))}
            {a.gmi === null ? <Muted style={{ fontSize: 13 }}>{tsafety.gmiNeeds}</Muted> : null}
          </Card>
          <Card testID="agp-ranges" style={{ gap: space.sm }}>
            <Explain id="tir">
              <Eyebrow>{a.source === 'sensor' ? tagp.tir : tagp.shares}</Eyebrow>
            </Explain>
            <View aria-hidden style={{ flexDirection: 'row', height: 14, gap: 2, borderRadius: radius.pill, overflow: 'hidden' }}>
              {[...RANGES].reverse().map((r) => (a.ranges[r] > 0 ? <View key={r} style={{ flexGrow: a.ranges[r], flexBasis: 0, minWidth: 3, backgroundColor: color(r), opacity: r === 'low' || r === 'high' ? 0.55 : 1 }} /> : null))}
            </View>
            {RANGES.map((r) => (
              <Row key={r} style={{ gap: space.sm }}>
                <View style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: color(r), opacity: r === 'low' || r === 'high' ? 0.55 : 1 }} />
                <Body style={{ flex: 1 }}>{tagp.ranges[r]}</Body>
                <Mono style={{ color: c.muted, fontSize: 13 }}>{limits(r, unit)}</Mono>
                <Display style={{ fontSize: 17, minWidth: 58, textAlign: 'right' }}>{rangeValue(a, whole, r)}</Display>
              </Row>
            ))}
            <Muted style={{ fontSize: 13 }}>{basisOf(a)}</Muted>
            <Muted style={{ fontSize: 13 }}>{tagp.usual}</Muted>
          </Card>
          <Card style={{ gap: space.sm }}>
            <Eyebrow>{tagp.curve}</Eyebrow>
            {runs(a.curve).length ? (
              <>
                <AgpChart curve={a.curve} unit={unit} />
                <Muted style={{ fontSize: 13 }}>{tagp.curveHint}</Muted>
              </>
            ) : (
              <Muted>{tagp.noCurve}</Muted>
            )}
          </Card>
          {Platform.OS === 'web' ? (
            <Card style={{ gap: space.md }}>
              <Field label={tagp.name} value={name} onChangeText={setName} maxLength={80} autoComplete="name" />
              <Button icon="share-outline" label={tagp.share} onPress={() => void get()} />
              {failed ? <Muted role="alert">{tagp.failed}</Muted> : null}
              <Muted style={{ fontSize: 13 }}>{tagp.dailyHint}</Muted>
            </Card>
          ) : null}
        </>
      )}
    </Screen>
  );
}
