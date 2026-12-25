import { type Href, router } from 'expo-router';
import { tsafety } from '@/lib/safetyText';
import type { ReactNode } from 'react';
import { View } from 'react-native';
import { MoodFace } from '@/components/MoodFace';
import { clock, useNow } from '@/components/diabetes';
import { Body, Button, Card, Eyebrow, Icon, Muted, Row, usePalette } from '@/components/ui';
import { space } from '@/constants/theme';
import { useCare, useChecks, useHasDiabetes } from '@/lib/careStore';
import { useGlucoseEntries } from '@/lib/cgmStore';
import { dayHasSomething, dosesToday, firstTomorrow, glucoseOn, isClosed, moodOn, wrapShown } from '@/lib/days';
import { useDays } from '@/lib/daysStore';
import { dayKey, formatGlucose, MIN_SHARE_READINGS } from '@/lib/diabetes';
import { useDiabetes } from '@/lib/diabetesStore';
import { num, t } from '@/lib/i18n';
import { useResolvedReminders } from '@/lib/remindersStore';
import { closedRhythm, onTimeRhythm, windowDays } from '@/lib/rhythm';
import { useStore } from '@/lib/store';

const tx = t.dayWeek;

/** One line of the wrap-up: an icon, then what happened. */
function Line({ icon, children, testID }: { icon: Parameters<typeof Icon>[0]['name']; children: ReactNode; testID?: string }) {
  const c = usePalette();
  return (
    <Row testID={testID} style={{ gap: space.sm, alignItems: 'flex-start' }}>
      <Icon name={icon} size={18} color={c.muted} style={{ marginTop: 2 }} />
      <View style={{ flex: 1 }}>{children}</View>
    </Row>
  );
}

/** In the evening, with something noted and the day still open. */
export function useEveningDue(): boolean {
  const now = useNow(60_000).getTime();
  const resolved = useResolvedReminders(now);
  const entries = useGlucoseEntries();
  const checks = useChecks();
  const { days, push } = useDays();
  const evening = push && !push.evening ? null : (push?.time ?? null);
  return wrapShown(now, evening) && dayHasSomething({ now, resolved, entries, checks }) && !isClosed(days, dayKey(new Date(now)));
}

/** The evening: what was noted, then "Clôturer la journée". Once closed, one quiet line. `folded`: only that line, the rest is behind its bubble (components/TodayBubbles.tsx). */
export function EveningWrap({ folded, onClosed }: { folded?: boolean; onClosed?: () => void }) {
  const c = usePalette();
  const now = useNow(60_000).getTime();
  const resolved = useResolvedReminders(now);
  const glucose = useGlucoseEntries();
  const logged = useDiabetes((s) => s.entries);
  const settings = useDiabetes((s) => s.settings);
  const diabetes = useHasDiabetes();
  const checks = useChecks();
  const moodFollowed = useCare((s) => !!s.care?.measures.includes('mood'));
  const items = useStore((s) => s.items);
  const { days, push, close, reopen } = useDays();
  const evening = push && !push.evening ? null : (push?.time ?? null);
  if (!wrapShown(now, evening)) return null;
  if (!dayHasSomething({ now, resolved, entries: glucose, checks })) return null;
  const day = dayKey(new Date(now));

  if (isClosed(days, day)) {
    return (
      <Row testID="day-closed" style={{ justifyContent: 'space-between', paddingHorizontal: space.xs }}>
        <Row style={{ gap: space.sm, flex: 1 }}>
          <Icon name="moon-outline" size={18} color={c.warm} />
          <Muted style={{ flex: 1 }}>{tx.closed}</Muted>
        </Row>
        <Button compact variant="ghost" label={tx.reopen} onPress={() => reopen(day)} />
      </Row>
    );
  }

  if (folded) return null;
  const doses = dosesToday(resolved, now, logged);
  const g = diabetes ? glucoseOn(glucose, day, settings) : null;
  const mood = moodOn(checks, day);
  const next = firstTomorrow(resolved, now, items);
  // The 7 days before this one: today isn't over yet.
  const week = windowDays(7, now, 1);
  const closed = closedRhythm(days, week);
  const onTime = onTimeRhythm(days, week);
  const rest = [doses.open ? tx.dosesOpen(doses.open) : '', doses.skipped ? tx.dosesSkipped(doses.skipped) : '', doses.pending ? tx.dosesPending(doses.pending) : ''].filter(Boolean);

  return (
    <Card testID="evening-wrap" style={{ gap: space.md }}>
      <Eyebrow>{tx.dayTitle}</Eyebrow>
      {doses.planned ? (
        <Line icon="medkit-outline" testID="wrap-doses">
          <Body>{tx.doses(doses.taken, doses.planned)}</Body>
          {rest.length ? <Muted style={{ fontSize: 13 }}>{rest.join(' · ')}</Muted> : null}
        </Line>
      ) : null}
      {g ? (
        <Line icon="pulse-outline" testID="wrap-glucose">
          <Body>{g.count < MIN_SHARE_READINGS ? tsafety.inRangeOf(Math.round((g.tir * g.count) / 100), g.count) : tx.inRange(g.tir)}</Body>
          <Muted style={{ fontSize: 13 }}>{`${tx.average(num(formatGlucose(g.avg, settings.unit)), settings.unit)} · ${tx.readings(g.count)}`}</Muted>
        </Line>
      ) : null}
      {mood !== null ? (
        <Row testID="wrap-mood" style={{ gap: space.sm }}>
          <MoodFace level={Math.round(mood)} size={24} />
          <Body>{`${tx.mood} ${tx.moodOf(num(Math.round(mood * 10) / 10))}`}</Body>
        </Row>
      ) : moodFollowed ? (
        <Button compact variant="soft" icon="happy-outline" label={tx.noteMood} onPress={() => router.push('/check' as Href)} style={{ alignSelf: 'flex-start' }} />
      ) : null}
      {next ? (
        <Line icon="calendar-outline" testID="wrap-tomorrow">
          <Body numberOfLines={1}>{next.at === null ? tx.tomorrowAllDay(next.title) : tx.tomorrow(clock(new Date(next.at).toISOString()), next.title)}</Body>
        </Line>
      ) : null}
      <View style={{ gap: 2 }}>
        <Muted style={{ fontSize: 13 }}>{tx.closedDays(closed.days, closed.of)}</Muted>
        {onTime.of ? <Muted style={{ fontSize: 13 }}>{tx.onTimeDays(onTime.days, onTime.of)}</Muted> : null}
      </View>
      <Button icon="moon-outline" label={tx.close} onPress={() => {
          close(day);
          onClosed?.();
        }}
      />
    </Card>
  );
}
