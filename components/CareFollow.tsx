import { type Href, router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { CareChart } from '@/components/CareChart';
import { Chip, useNow } from '@/components/diabetes';
import { Fold } from '@/components/Flow';
import { Body, Button, Card, Empty, Eyebrow, Icon, Muted, Row, usePalette } from '@/components/ui';
import { font, size, space } from '@/constants/theme';
import { band, dayOf, defOf, EMPTY_CARE, forMind, keysOf, lastDays, maxScore, resultsOf, score, testsFor, testWait } from '@/lib/care';
import { idsIn } from '@/lib/careFormat';
import { useCare, useCareReady, useChecks } from '@/lib/careStore';
import { tca } from '@/lib/careText';

const PERIODS = [7, 14, 30];

/** Suivi, the check-in side: how each measure goes, and the questionnaires. */
export function CareFollow() {
  const c = usePalette();
  const ready = useCareReady();
  const saved = useCare((s) => s.care);
  const tracks = useCare((s) => s.tracks);
  const checks = useChecks();
  const now = useNow(60_000).getTime();
  const [period, setPeriod] = useState(14);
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
          {charts.length ? (
            <Fold items={charts} first={3}>{(id) => <CareChart key={id} id={id} custom={care.custom} checks={checks} days={period} now={now} />}</Fold>
          ) : <Muted>{tca.noneYet}</Muted>}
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

      {forMind(care) ? <Button variant="soft" icon="heart-outline" label={tca.support} onPress={() => router.push('/support' as Href)} /> : null}

    </View>
  );
}
