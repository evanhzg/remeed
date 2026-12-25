import { Explain } from '@/components/Explain';
import type { ExplainId } from '@/lib/explain';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { Chip, rangeColor, useNow } from '@/components/diabetes';
import { Body, Button, Card, Display, Empty, Eyebrow, Mono, Muted, Row, usePalette } from '@/components/ui';
import { radius, space } from '@/constants/theme';
import { dayKey, dayRanges, formatGlucose, MIN_SHARE_READINGS, stats, type Entry, type Settings } from '@/lib/diabetes';
import { useGlucoseEntries } from '@/lib/cgmStore';
import { useDiabetes, useDiabetesReady } from '@/lib/diabetesStore';
import { tfl } from '@/lib/flowText';
import { dateLocale, num, t } from '@/lib/i18n';
import { tsafety } from '@/lib/safetyText';

const PERIODS = [7, 14, 30];
/** More readings a day than this come from a sensor. */
const BY_HAND = 24;

function Stat({ label, value, id }: { label: string; value: string; id?: ExplainId }) {
  const text = <Muted style={{ fontSize: 12 }}>{label}</Muted>;
  return (
    <View style={{ width: '50%', gap: 2, alignItems: 'flex-start' }}>
      {id ? <Explain id={id}>{text}</Explain> : text}
      <Display>{value}</Display>
    </View>
  );
}

/** Suivi, the glucose side: averages, time in range, and how each day went. */
export function GlucoseFollow() {
  const c = usePalette();
  const ready = useDiabetesReady();
  const entries = useDiabetes((s) => s.entries);
  const settings = useDiabetes((s) => s.settings);
  const [period, setPeriod] = useState(14);
  const now = useNow(60_000);
  // Statistics count sensor readings too, not only what was logged (that is the journal).
  const glucose = useGlucoseEntries();
  const r = stats(glucose, period, settings, now);
  const g = (v: number) => num(formatGlucose(v, settings.unit));
  const bar = [
    { label: t.below, pct: r.below, color: rangeColor(c, 'low') },
    { label: t.inRange, pct: r.inRange, color: rangeColor(c, 'in') },
    { label: t.above, pct: r.above, color: rangeColor(c, 'high') },
  ];

  return (
    <View style={{ gap: space.lg }}>
      {ready && !entries.length && !glucose.length ? (
        <Empty icon="pulse-outline" scene="drop" title={t.firstLog} hint={t.firstLogHint} action={<Button icon="add" label={t.logAction} onPress={() => router.push('/log')} />} />
      ) : (
        <>
          <Row style={{ gap: space.sm }}>
            {PERIODS.map((p) => (
              <Chip key={p} label={t.days(p)} on={p === period} onPress={() => setPeriod(p)} />
            ))}
          </Row>

          <Card style={{ gap: space.lg }}>
            {r.count ? (
              <>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: space.md }}>
                  <Stat label={`${t.average} (${settings.unit})`} value={g(r.avg!)} id="avg" />
                  <Stat label={t.gmi} value={r.gmi === undefined ? tsafety.notEnough : `${num(r.gmi.toFixed(1))}\u00a0%`} id="gmi" />
                  {/* Counted one by one: with a sensor's hundreds of readings a day, the share below says it better. */}
                  {r.perDay < BY_HAND ? (
                    <>
                      <Stat label={t.hypos} value={String(r.hypos)} id="hypos" />
                      <Stat label={t.perDayReadings} value={num(r.perDay)} />
                    </>
                  ) : null}
                </View>
                <View style={{ gap: space.sm }}>
                  {r.count < MIN_SHARE_READINGS ? (
                    <>
                      <Body>{tsafety.inRangeOf(Math.round((r.inRange * r.count) / 100), r.count)}</Body>
                      <Muted style={{ fontSize: 12 }}>{tsafety.sharesFrom(MIN_SHARE_READINGS)}</Muted>
                    </>
                  ) : (
                    <>
                      <View style={{ flexDirection: 'row', height: 14, borderRadius: radius.pill, overflow: 'hidden', backgroundColor: c.bgMuted }}>
                        {bar.map((b) => (
                          <View key={b.label} style={{ flex: b.pct, backgroundColor: b.color }} />
                        ))}
                      </View>
                      <Row style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: space.sm }}>
                        {bar.map((b) => (
                          <Mono key={b.label} style={{ fontSize: 12, color: b.color }}>{`${b.label} ${b.pct}\u00a0%`}</Mono>
                        ))}
                      </Row>
                      <Muted style={{ fontSize: 12 }}>{tsafety.basis(r.count, r.days)}</Muted>
                    </>
                  )}
                  {r.gmi === undefined ? <Muted style={{ fontSize: 12 }}>{tsafety.gmiNeeds}</Muted> : null}
                  <Muted style={{ fontSize: 12 }}>{`${t.targets} ${g(settings.low)}–${g(settings.high)} ${settings.unit} · ${t.disclaimer}`}</Muted>
                </View>
              </>
            ) : (
              <Muted>{t.noReadings}</Muted>
            )}
          </Card>

          <DayBars entries={glucose} settings={settings} period={period} now={now} />
        </>
      )}
    </View>
  );
}

/** A bar a day, under, in and over the target: which days were hard, at a glance. A day without a reading stays empty. */
function DayBars({ entries, settings, period, now }: { entries: Entry[]; settings: Settings; period: number; now: Date }) {
  const c = usePalette();
  const today = dayKey(now);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- once a day, not at every tick of the clock
  const days = useMemo(() => dayRanges(entries, period, settings, now), [entries, period, settings, today]);
  const short = (day: string) => new Date(`${day}T12:00:00`).toLocaleDateString(dateLocale, { day: 'numeric', month: 'short' });
  if (days.filter((d) => d.count).length < 2) return null;
  return (
    <Card testID="day-bars" style={{ gap: space.md }}>
      <Eyebrow>{tfl.perDay}</Eyebrow>
      <View role="img" aria-label={tfl.dayBars(period)} style={{ flexDirection: 'row', height: 96, gap: period > 14 ? 3 : 6 }}>
        {days.map((d) => (
          <View key={d.day} style={{ flex: 1, borderRadius: 4, overflow: 'hidden', gap: 1, backgroundColor: d.count ? 'transparent' : c.bgMuted }}>
            {d.above ? <View style={{ flex: d.above, backgroundColor: rangeColor(c, 'high') }} /> : null}
            {d.inRange ? <View style={{ flex: d.inRange, backgroundColor: rangeColor(c, 'in') }} /> : null}
            {d.below ? <View style={{ flex: d.below, backgroundColor: rangeColor(c, 'low') }} /> : null}
          </View>
        ))}
      </View>
      <Row style={{ justifyContent: 'space-between' }}>
        <Mono style={{ fontSize: 12, color: c.muted }}>{short(days[0].day)}</Mono>
        <Mono style={{ fontSize: 12, color: c.muted }}>{t.today_}</Mono>
      </Row>
    </Card>
  );
}
