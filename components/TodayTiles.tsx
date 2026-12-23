import { type Href, router } from 'expo-router';
import { type ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import { rangeColor, TREND_ARROW, useNow } from '@/components/diabetes';
import { upcomingLines } from '@/components/Upcoming';
import { Body, Icon, type IconName, Muted, usePalette } from '@/components/ui';
import { font, radius, space } from '@/constants/theme';
import { checksToday } from '@/lib/care';
import { useChecks } from '@/lib/careStore';
import { tca } from '@/lib/careText';
import { cgmTrend, isSensorId } from '@/lib/cgm';
import { useCgm, useGlucoseEntries } from '@/lib/cgmStore';
import { tripItems } from '@/lib/consume';
import { tde } from '@/lib/designText';
import { classify, formatGlucose, latest, trend } from '@/lib/diabetes';
import { useDiabetes } from '@/lib/diabetesStore';
import { dueSteps, localDay } from '@/lib/goals';
import { useGoals } from '@/lib/goalsStore';
import { num, t, ttoday } from '@/lib/i18n';
import { sortLists } from '@/lib/lists';
import { useLists } from '@/lib/listsStore';
import { sortByUrgency, status } from '@/lib/predict';
import { isPouchReminder } from '@/lib/pouches';
import { CHECK_IN, needsAttention } from '@/lib/reminders';
import { useResolvedReminders } from '@/lib/remindersStore';
import { useStore } from '@/lib/store';
import type { TodayBlock } from '@/lib/todayLayout';
import { dueToday } from '@/lib/workout';

const tx = tde.tiles;

/** Small tiles two to a row; an odd last one takes the width. */
export function Tiles({ blocks }: { blocks: TodayBlock[] }) {
  return (
    <View testID="today-tiles" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
      {blocks.map((b) => {
        const Tile = TILE[b];
        return <Tile key={b} />;
      })}
    </View>
  );
}

/** One fact and its colour; the rest is a tap away. A tile always shows, so that the page keeps its shape. */
function Tile({ block, icon, value, sub, color, href }: { block: TodayBlock; icon: IconName; value: string; sub?: string; color?: string; href: string }) {
  const c = usePalette();
  return (
    <Pressable
      testID={`tile-${block}`}
      accessibilityRole="link"
      accessibilityLabel={[ttoday.blocks[block], value, sub].filter(Boolean).join(', ')}
      onPress={() => router.navigate(href as Href)}
      style={({ pressed }) => ({ flexGrow: 1, flexBasis: '45%', minWidth: 0, minHeight: 104, gap: 2, padding: space.md, borderRadius: radius.lg, borderWidth: 1, borderColor: c.line, backgroundColor: pressed ? c.bgMuted : c.surface, boxShadow: c.shadowCard })}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 'auto' }}>
        <Icon name={icon} size={16} color={c.muted} />
        <Muted numberOfLines={1} style={{ flex: 1, fontSize: 13 }}>{ttoday.blocks[block]}</Muted>
      </View>
      <Body numberOfLines={1} style={{ fontFamily: font.display, fontSize: 20, lineHeight: 27, color: color ?? c.ink }}>{value}</Body>
      <Muted numberOfLines={1} style={{ fontSize: 13 }}>{sub ?? '\u00a0'}</Muted>
    </Pressable>
  );
}

function Glucose() {
  const c = usePalette();
  const entries = useGlucoseEntries();
  const readings = useCgm((s) => s.readings);
  const settings = useDiabetes((s) => s.settings);
  const now = useNow();
  const last = latest(entries, 'glucose');
  if (!last) return <Tile block="glucose" icon="water-outline" value="—" sub={tx.noReading} href="/follow" />;
  const arrow = isSensorId(last.id) ? cgmTrend(readings, last.at) : trend(entries, last);
  return (
    <Tile
      block="glucose"
      icon="water-outline"
      value={`${num(formatGlucose(last.value, settings.unit))}${arrow ? ` ${TREND_ARROW[arrow]}` : ''}`}
      sub={t.ago(Math.max(0, Math.floor((now.getTime() - Date.parse(last.at)) / 60_000)))}
      color={rangeColor(c, classify(last.value, settings))}
      href="/follow"
    />
  );
}

function Care() {
  const now = useNow(60_000).getTime();
  const last = checksToday(useChecks(), now)[0];
  const mood = last?.values.mood;
  return <Tile block="care" icon="happy-outline" value={last ? (mood ? tca.moods[mood - 1] : tx.done) : tx.todo} sub={tx.today} href={last ? `/check?id=${last.id}` : '/check'} />;
}

function Reminders() {
  const c = usePalette();
  const list = useResolvedReminders().filter((r) => needsAttention(r) && r.preset !== CHECK_IN && !isPouchReminder(r));
  const late = list.some((r) => r.state === 'overdue');
  return <Tile block="reminders" icon="alarm-outline" value={list.length ? tx.left(list.length) : tx.none} sub={list[0]?.title ?? tx.today} color={late ? c.warn : undefined} href="/plan" />;
}

function Pharmacy() {
  const items = useStore((s) => s.items);
  const entries = useDiabetes((s) => s.entries);
  const list = useLists((s) => s.lists.find((l) => l.kind === 'pharmacy')?.id);
  const lines = tripItems(items, entries, Date.now());
  return <Tile block="pharmacy" icon="medkit-outline" value={lines.length ? tx.buy(lines.length) : tx.fine} sub={lines[0]?.item.name} href={list ? `/lists/${list}` : '/groceries'} />;
}

function Workout() {
  const lists = useLists((s) => s.lists);
  const entries = useLists((s) => s.entries);
  const due = sortLists(lists).filter((l) => dueToday(l, entries, Date.now()));
  return <Tile block="workout" icon="barbell-outline" value={due.length ? due[0].name : tx.none} sub={due.length ? tx.todo : tx.today} href={due.length ? `/lists/${due[0].id}` : '/groceries'} />;
}

function Goals() {
  const goals = useGoals((s) => s.goals);
  const steps = useGoals((s) => s.steps);
  const due = dueSteps(goals, steps, localDay());
  return <Tile block="goals" icon="flag-outline" value={due.length ? tx.steps(due.length) : tx.none} sub={due[0]?.title ?? tx.today} href="/plan?tab=goals" />;
}

function Stock() {
  const c = usePalette();
  const items = useStore((s) => s.items);
  const entries = useDiabetes((s) => s.entries);
  const sorted = sortByUrgency(items).filter((i) => status(i).level !== 'ok');
  const later = upcomingLines(items, entries, new Set(sorted.map((i) => i.id)));
  const n = new Set([...sorted.map((i) => i.id), ...later.map((l) => l.item.id)]).size;
  return <Tile block="stock" icon="cube-outline" value={n ? tx.items(n) : tx.fine} sub={(sorted[0] ?? later[0]?.item)?.name} color={sorted.some((i) => status(i).level === 'now') ? c.danger : undefined} href="/stock" />;
}

const TILE: Record<TodayBlock, () => ReactNode> = { glucose: Glucose, care: Care, reminders: Reminders, pharmacy: Pharmacy, workout: Workout, goals: Goals, stock: Stock };
