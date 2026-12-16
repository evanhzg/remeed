import { type Href, router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Platform, Share, View } from 'react-native';
import { Chip, EntryRow, rangeColor, useNow } from '@/components/diabetes';
import { Button, Card, Empty, H2, Mono, Muted, Row, Screen, Title, usePalette } from '@/components/ui';
import { font, radius, space } from '@/constants/theme';
import { dayKey, formatGlucose, groupByDay, stats, toCsv, type Entry, type Settings } from '@/lib/diabetes';
import { useGlucoseEntries } from '@/lib/cgmStore';
import { useDiabetes, useDiabetesReady } from '@/lib/diabetesStore';
import { dateLocale, num, t, tpump } from '@/lib/i18n';

const PERIODS = [7, 14, 30];
const PAGE = 14;

function exportCsv(entries: Entry[], settings: Settings) {
  const csv = toCsv(entries, settings);
  if (Platform.OS !== 'web') return void Share.share({ message: csv });
  // The BOM makes Excel read the accents correctly.
  const url = URL.createObjectURL(new Blob(['﻿', csv], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `remeed-${dayKey(new Date())}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** "Mardi 12 janvier": only the first letter is a capital in French. */
function dayTitle(day: string) {
  const s = new Date(`${day}T12:00:00`).toLocaleDateString(dateLocale, { weekday: 'long', day: 'numeric', month: 'long' });
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ width: '50%', gap: 2 }}>
      <Muted style={{ fontSize: 12 }}>{label}</Muted>
      <Mono style={{ fontSize: 22, fontFamily: font.monoMedium }}>{value}</Mono>
    </View>
  );
}

export default function Follow() {
  const c = usePalette();
  const ready = useDiabetesReady();
  const entries = useDiabetes((s) => s.entries);
  const settings = useDiabetes((s) => s.settings);
  const [period, setPeriod] = useState(14);
  const [shown, setShown] = useState(PAGE);
  const now = useNow(60_000);
  const days = useMemo(() => groupByDay(entries), [entries]);
  // Statistics count sensor readings too; the day list shows only what was logged.
  const glucose = useGlucoseEntries();
  const r = stats(glucose, period, settings, now);
  const g = (v: number) => num(formatGlucose(v, settings.unit));
  const bar = [
    { label: t.below, pct: r.below, color: rangeColor(c, 'low') },
    { label: t.inRange, pct: r.inRange, color: rangeColor(c, 'in') },
    { label: t.above, pct: r.above, color: rangeColor(c, 'high') },
  ];

  return (
    <Screen>
      <Row style={{ justifyContent: 'space-between' }}>
        <Title>{t.follow}</Title>
        <Button variant="soft" icon="settings-outline" accessibilityLabel={t.diabetesSettings} onPress={() => router.push('/diabetes-settings' as Href)} />
      </Row>

      {ready && !entries.length ? (
        <Empty icon="pulse-outline" title={t.firstLog} hint={t.firstLogHint} action={<Button icon="add" label={t.logAction} onPress={() => router.push('/log')} />} />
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
                  <Stat label={`${t.average} (${settings.unit})`} value={g(r.avg!)} />
                  <Stat label={t.gmi} value={`${num(r.gmi!.toFixed(1))}\u00a0%`} />
                  <Stat label={t.hypos} value={String(r.hypos)} />
                  <Stat label={t.perDayReadings} value={num(r.perDay)} />
                </View>
                <View style={{ gap: space.sm }}>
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
                  <Muted style={{ fontSize: 12 }}>{`${t.targets} ${g(settings.low)}–${g(settings.high)} ${settings.unit} · ${t.disclaimer}`}</Muted>
                </View>
              </>
            ) : (
              <Muted>{t.noReadings}</Muted>
            )}
          </Card>

          <Button variant="outline" icon="download-outline" label={t.exportCsv} onPress={() => exportCsv(entries, settings)} />

          {days.slice(0, shown).map(({ day, entries: list, summary }) => (
            <View key={day}>
              <H2 style={{ fontSize: 18 }}>{dayTitle(day)}</H2>
              <Muted style={{ fontSize: 13, marginBottom: space.xs }}>
                {[
                  summary.avg !== undefined && `${t.average} ${g(summary.avg)} (${g(summary.min!)}–${g(summary.max!)})`,
                  `${t.rapid} ${num(summary.rapid)} U`,
                  `${t.basal} ${num(summary.basal)} U`,
                  `${num(summary.carbs)} g`,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </Muted>
              {summary.autoRapid || summary.autoBasal ? (
                <Muted style={{ fontSize: 13, marginBottom: space.xs }}>
                  {tpump.smartguard(summary.autoRapid && num(summary.autoRapid), summary.autoBasal && num(summary.autoBasal))}
                </Muted>
              ) : null}
              {list.filter((e) => !e.auto).map((e) => (
                <EntryRow key={e.id} entry={e} settings={settings} />
              ))}
            </View>
          ))}
          {days.length > shown && <Button variant="soft" label={t.showMore} onPress={() => setShown(shown + PAGE)} />}
        </>
      )}
    </Screen>
  );
}
