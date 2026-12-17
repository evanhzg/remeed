import { type Href, router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { CareChart } from '@/components/CareChart';
import { Chip, clock, useNow } from '@/components/diabetes';
import { MoodFace } from '@/components/MoodFace';
import { Body, Button, Card, Empty, Eyebrow, Icon, Muted, Row, usePalette } from '@/components/ui';
import { font, size, space } from '@/constants/theme';
import { band, dayOf, defOf, EMPTY_CARE, forMind, keysOf, lastDays, maxScore, resultsOf, score, testsFor, testWait } from '@/lib/care';
import { dayLabel, formatValue, idsIn } from '@/lib/careFormat';
import { useCare, useCareReady, useChecks } from '@/lib/careStore';
import { measureName, tca } from '@/lib/careText';

const PERIODS = [7, 14, 30];
const PAGE = 10;

/** Suivi, the check-in side: how each measure goes, the questionnaires, and what was noted. */
export function CareFollow() {
  const c = usePalette();
  const ready = useCareReady();
  const saved = useCare((s) => s.care);
  const tracks = useCare((s) => s.tracks);
  const checks = useChecks();
  const now = useNow(60_000).getTime();
  const [period, setPeriod] = useState(14);
  const [shown, setShown] = useState(PAGE);
  if (!ready) return null;
  const care = saved ?? EMPTY_CARE;

  if (!care.measures.length && !tracks.length)
    return <Empty icon="heart-outline" title={tca.chooseTitle} hint={tca.chooseBody} action={<Button icon="options-outline" label={tca.choose} onPress={() => router.push('/settings/care' as Href)} />} />;

  const from = lastDays(period, now)[0];
  const recent = checks.filter((x) => dayOf(x.at) >= from);
  const charts = [...new Set([...care.measures, ...recent.flatMap((x) => idsIn(x, care))])].filter((id) => defOf(id, care.custom) && recent.some((x) => keysOf(id).some((k) => k in x.values)));
  const tests = [...new Set([...testsFor(care), ...(['phq9', 'gad7'] as const).filter((k) => resultsOf(tracks, k).length)])];

  return (
    <View testID="care-follow" style={{ gap: space.lg }}>
      {checks.length ? (
        <>
          <Row style={{ gap: space.sm }}>
            {PERIODS.map((p) => (
              <Chip key={p} label={tca.period(p)} on={p === period} onPress={() => setPeriod(p)} />
            ))}
          </Row>
          {charts.length ? charts.map((id) => <CareChart key={id} id={id} custom={care.custom} checks={checks} days={period} now={now} />) : <Muted>{tca.noneYet}</Muted>}
        </>
      ) : (
        <Empty icon="happy-outline" title={tca.empty} hint={tca.emptyHint} action={<Button icon="add" label={tca.check} onPress={() => router.push('/check' as Href)} />} />
      )}

      {tests.length ? (
        <Card style={{ gap: space.sm }}>
          <Eyebrow>{tca.tests}</Eyebrow>
          <Muted>{tca.testHint}</Muted>
          {tests.map((k) => {
            const last = resultsOf(tracks, k)[0];
            const wait = testWait(tracks, k, now);
            const total = last ? score(last.answers) : 0;
            return (
              <Pressable
                key={k}
                accessibilityRole="button"
                accessibilityLabel={tca.testName[k]}
                onPress={() => router.push(`/questionnaire/${k}` as Href)}
                style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: size.tap + 8, borderTopWidth: 1, borderTopColor: c.line, backgroundColor: pressed ? c.bgMuted : 'transparent' })}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Body style={{ fontFamily: font.textMedium }}>{tca.testName[k]}</Body>
                  <Muted style={{ fontSize: 13 }}>{last ? `${total} / ${maxScore(k)} · ${tca.bands[k][band(k, total)]} · ${wait ? tca.wait(wait) : tca.refill}` : tca.start}</Muted>
                </View>
                <Icon name="chevron-forward" size={18} color={c.muted} />
              </Pressable>
            );
          })}
        </Card>
      ) : null}

      <Card style={{ gap: space.sm }}>
        <Eyebrow>{forMind(care) ? tca.plan : tca.report}</Eyebrow>
        {forMind(care) ? <Button variant="soft" icon="heart-outline" label={tca.support} onPress={() => router.push('/support' as Href)} /> : null}
        <Muted>{tca.reportHint}</Muted>
        <Button variant="soft" icon="document-text-outline" label={tca.report} onPress={() => router.push('/report' as Href)} />
      </Card>

      {checks.length ? (
        <View style={{ gap: space.sm }}>
          <Eyebrow>{tca.history}</Eyebrow>
          <Card style={{ paddingVertical: space.xs }}>
            {checks.slice(0, shown).map((x, i) => (
              <Pressable
                key={x.id}
                testID="check-row"
                accessibilityRole="button"
                onPress={() => router.push(`/check?id=${x.id}` as Href)}
                style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.sm, minHeight: size.tap + 8, borderTopWidth: i ? 1 : 0, borderTopColor: c.line, backgroundColor: pressed ? c.bgMuted : 'transparent' })}>
                {x.values.mood ? <MoodFace level={x.values.mood} size={32} /> : <View style={{ width: 32, alignItems: 'center' }}><Icon name="create-outline" size={20} color={c.muted} /></View>}
                <View style={{ flex: 1, gap: 2 }}>
                  <Muted style={{ fontSize: 13 }}>{`${dayLabel(dayOf(x.at))}, ${clock(x.at)}`}</Muted>
                  <Body style={{ fontSize: 15 }}>{idsIn(x, care).map((id) => (id === 'mood' ? formatValue(id, x.values, care.custom) : `${measureName(id, care.custom)} ${formatValue(id, x.values, care.custom)}`)).join(' · ')}</Body>
                  {x.note ? <Muted numberOfLines={3}>{x.note}</Muted> : null}
                </View>
              </Pressable>
            ))}
          </Card>
          {checks.length > shown ? <Button variant="soft" label={tca.more} onPress={() => setShown(shown + PAGE * 2)} /> : null}
        </View>
      ) : null}
    </View>
  );
}
