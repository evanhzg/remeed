import { type Href, router } from 'expo-router';
import { formatGlucose, MIN_SHARE_READINGS } from '@/lib/diabetes';
import { tsafety } from '@/lib/safetyText';
import { type ReactNode, useEffect, useMemo } from 'react';
import { Pressable, View } from 'react-native';
import { dropped } from '@/components/Drop';
import { MoodFace } from '@/components/MoodFace';
import { useNow } from '@/components/diabetes';
import { Body, Card, Display, Eyebrow, goBack, Mono, Muted, PageHeader, Row, Screen, usePalette } from '@/components/ui';
import { WeekBars } from '@/components/WeekBars';
import { WrappedLink } from '@/components/WrappedLink';
import { size, space } from '@/constants/theme';
import { useChecks, useHasDiabetes } from '@/lib/careStore';
import { useGlucoseEntries } from '@/lib/cgmStore';
import { useDays } from '@/lib/daysStore';
import { useDiabetes } from '@/lib/diabetesStore';
import { useGoals } from '@/lib/goalsStore';
import { seeing } from '@/lib/itemTypes';
import { dateLocale, num, t, tName } from '@/lib/i18n';
import { DAY_MS } from '@/lib/predict';
import { useReminders } from '@/lib/remindersStore';
import { useStore } from '@/lib/store';
import { weekCardShown, weekKey, weekReview } from '@/lib/week';

const tx = t.dayWeek;
const short = (day: string) => new Date(`${day}T12:00:00`).toLocaleDateString(dateLocale, { day: 'numeric', month: 'short' });
const when = (at: number, timed: boolean) =>
  new Date(at).toLocaleString(dateLocale, { weekday: 'long', day: 'numeric', month: 'short', ...(timed ? { hour: '2-digit', minute: '2-digit' } : {}) });
const one = (v: number) => num(Math.round(v * 10) / 10);

function Section({ id, title, value, sentence, children }: { id: string; title: string; value?: ReactNode; sentence: string; children?: ReactNode }) {
  return (
    <Card testID={`week-${id}`} style={{ gap: space.md }}>
      <Eyebrow>{title}</Eyebrow>
      {value ?? null}
      <Body>{sentence}</Body>
      {children}
    </Card>
  );
}

/** A row of a list in a section (what runs out, an appointment): a link when it has a page. */
function Item({ title, sub, onPress }: { title: string; sub: string; onPress?: () => void }) {
  const c = usePalette();
  return (
    <Pressable accessibilityRole={onPress ? 'link' : undefined} disabled={!onPress} onPress={onPress} style={{ minHeight: size.tap, justifyContent: 'center', borderTopWidth: 1, borderTopColor: c.line, gap: 2 }}>
      <Body numberOfLines={1}>{title}</Body>
      <Mono numberOfLines={1} style={{ fontSize: 13, color: c.muted }}>
        {sub}
      </Mono>
    </Pressable>
  );
}

export default dropped(Week);

/** The last 7 days beside the 7 before: what was noted and what is coming. Descriptive only. */
function Week() {
  const now = useNow(60_000).getTime();
  const days = useDays((s) => s.days);
  const seeWeek = useDays((s) => s.seeWeek);
  const entries = useGlucoseEntries();
  const settings = useDiabetes((s) => s.settings);
  const diabetes = useHasDiabetes();
  const checks = useChecks();
  const items = useStore((s) => s.items);
  const moves = useStore((s) => s.moves);
  const reminders = useReminders((s) => s.reminders);
  const goals = useGoals((s) => s.goals);
  const steps = useGoals((s) => s.steps);

  // Opened: the card on Today has done its job for this week.
  const shown = weekCardShown(now);
  const key = weekKey(now);
  useEffect(() => {
    if (shown) seeWeek(key);
  }, [shown, key, seeWeek]);

  const w = useMemo(
    () => weekReview({ now, days, entries, settings, diabetes, checks, items, see: seeing(entries, moves, now), reminders, goals, steps }),
    [now, days, entries, moves, settings, diabetes, checks, items, reminders, goals, steps],
  );
  const unit = settings.unit;

  return (
    <Screen>
      <PageHeader back title={tx.weekTitle} onClose={() => goBack('/' as Href)} />
      <Mono style={{ fontSize: 13 }}>{tx.range(short(w.days[0]), short(w.days[6]))}</Mono>

      {w.doses ? (
        <Section id="doses" title={tx.dosesTitle} value={<Display>{`${w.doses.cur} %`}</Display>} sentence={tx.dosesWeek(w.doses.cur!, w.doses.prev)}>
          <WeekBars days={w.days} values={w.doses.perDay} label={tx.dosesWeek(w.doses.cur!, w.doses.prev)} />
          {w.rhythm.onTime.of ? <Muted>{tx.onTimeDays(w.rhythm.onTime.days, w.rhythm.onTime.of)}</Muted> : null}
        </Section>
      ) : null}

      {w.glucose && w.glucose.tir.cur !== null ? (
        <Section
          id="glucose"
          title={tx.glucoseTitle}
          value={<Display>{w.glucose.count < MIN_SHARE_READINGS ? `${Math.round((w.glucose.tir.cur * w.glucose.count) / 100)} / ${w.glucose.count}` : `${w.glucose.tir.cur} %`}</Display>}
          sentence={w.glucose.count < MIN_SHARE_READINGS ? tsafety.inRangeOf(Math.round((w.glucose.tir.cur * w.glucose.count) / 100), w.glucose.count) : tx.tirWeek(w.glucose.tir.cur, w.glucose.tir.prev)}>
          {/* Bars are percentages too, on screen and read aloud. */}
          {w.glucose.count < MIN_SHARE_READINGS ? null : <WeekBars days={w.days} values={w.glucose.perDay} label={tx.tirWeek(w.glucose.tir.cur, w.glucose.tir.prev)} />}
          <Muted>{tx.avgWeek(num(formatGlucose(w.glucose.avg.cur!, unit)), unit, w.glucose.avg.prev === null ? null : num(formatGlucose(w.glucose.avg.prev, unit)))}</Muted>
        </Section>
      ) : null}

      <Section id="closed" title={tx.closedTitle} value={<Display>{`${w.closed.cur} / 7`}</Display>} sentence={tx.closedWeek(w.closed.cur, w.closed.prev)}>
        <WeekBars dots days={w.days} values={w.closed.perDay} label={tx.closedWeek(w.closed.cur, w.closed.prev)} />
      </Section>

      {w.mood ? (
        <Section
          id="mood"
          title={tx.moodTitle}
          value={
            <Row style={{ gap: space.sm }}>
              <MoodFace level={Math.round(w.mood.cur!)} size={36} />
              <Display>{tx.moodOf(one(w.mood.cur!))}</Display>
            </Row>
          }
          sentence={tx.moodWeek(one(w.mood.cur!), w.mood.prev === null ? null : one(w.mood.prev))}>
          <WeekBars days={w.days} values={w.mood.perDay} max={5} label={tx.moodWeek(one(w.mood.cur!), w.mood.prev === null ? null : one(w.mood.prev))} />
        </Section>
      ) : null}

      {w.steps ? (
        <Section id="steps" title={tx.stepsTitle} value={<Display>{String(w.steps.cur)}</Display>} sentence={tx.stepsWeek(w.steps.cur, w.steps.prev)}>
          {w.steps.titles.length ? <Muted numberOfLines={2}>{w.steps.titles.join(' · ')}</Muted> : null}
        </Section>
      ) : null}

      <Section id="runout" title={tx.runoutTitle} sentence={w.runout.length ? tx.runoutSome(w.runout.length) : tx.runoutNone}>
        {w.runout.length ? (
          <View>
            {w.runout.slice(0, 5).map((r) => (
              <Item key={r.id} title={tName(r.name)} sub={tx.inDays(Math.floor((r.at - now) / DAY_MS))} onPress={() => router.push(`/item/${r.id}` as Href)} />
            ))}
          </View>
        ) : null}
      </Section>

      <Section id="appointments" title={tx.apptTitle} sentence={w.appointments.length ? tx.apptSome(w.appointments.length) : tx.apptNone}>
        {w.appointments.length ? (
          <View>
            {w.appointments.slice(0, 5).map((a) => (
              <Item key={a.id} title={a.practitioner ? `${a.title} — ${a.practitioner}` : a.title} sub={when(a.at, a.timed)} onPress={() => router.push(`/reminder?id=${encodeURIComponent(a.id)}` as Href)} />
            ))}
          </View>
        ) : null}
      </Section>

      <WrappedLink />

      <Muted style={{ fontSize: 13, textAlign: 'center' }}>{tx.note}</Muted>
    </Screen>
  );
}
