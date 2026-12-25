import { useMemo } from 'react';
import { View } from 'react-native';
import { useNow } from '@/components/diabetes';
import { Body, Card, Empty, goBack, H2, Mono, Muted, PageHeader, Row, Screen, usePalette } from '@/components/ui';
import { radius, space } from '@/constants/theme';
import { useChecks } from '@/lib/careStore';
import { useGlucoseEntries } from '@/lib/cgmStore';
import { dailyValues, type Pattern, patterns } from '@/lib/patterns';
import { tpat } from '@/lib/patternsText';

/** Links seen in the person's own data: described, with how sure and on how many days. */
export default function Patterns() {
  const checks = useChecks();
  const entries = useGlucoseEntries();
  const day = useNow(600_000).toDateString();
  // eslint-disable-next-line react-hooks/exhaustive-deps -- worked out again once a day, or when the data changes
  const list = useMemo(() => patterns(dailyValues(checks, entries, Date.now())), [checks, entries, day]);
  return (
    <Screen>
      <PageHeader title={tpat.title} back onClose={() => goBack('/follow')} />
      <Body>{tpat.intro}</Body>
      {list.length ? list.map((p) => <PatternCard key={p.id} p={p} />) : <Empty icon="git-compare-outline" title={tpat.none} hint={tpat.noneHint} />}
      {list.length ? (
        <View style={{ gap: space.sm }}>
          <Muted style={{ fontSize: 13 }}>{tpat.how}</Muted>
          <Muted style={{ fontSize: 13 }}>{tpat.care}</Muted>
        </View>
      ) : null}
    </Screen>
  );
}

function PatternCard({ p }: { p: Pattern }) {
  const [low, high] = tpat.groups(p);
  return (
    <Card testID="pattern" style={{ gap: space.sm, opacity: p.level === 'none' ? 0.75 : 1 }}>
      <H2>{tpat.names[p.id]}</H2>
      <Row style={{ flexWrap: 'wrap', gap: space.xs }}>
        <Tag text={tpat.levels[p.level]} strong={p.level === 'clear' || p.level === 'likely'} />
        <Tag text={tpat.basis(p.days)} />
      </Row>
      <Body>{tpat.line(low, p.low.days, tpat.value(p.y, p.low.avg))}</Body>
      <Body>{tpat.line(high, p.high.days, tpat.value(p.y, p.high.avg))}</Body>
    </Card>
  );
}

function Tag({ text, strong }: { text: string; strong?: boolean }) {
  const c = usePalette();
  return (
    <View style={{ paddingHorizontal: space.sm, paddingVertical: 4, borderRadius: radius.pill, backgroundColor: strong ? c.accentSoft : c.bgMuted }}>
      <Mono style={{ fontSize: 13, color: strong ? c.accentText : c.ink2 }}>{text}</Mono>
    </View>
  );
}
