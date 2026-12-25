import { type Href, router } from 'expo-router';
import { Fragment, type ReactNode, useState } from 'react';
import { Pressable, View } from 'react-native';
import { GlucoseChart, rangeColor, TREND_ARROW, useNow } from '@/components/diabetes';
import { upcomingLines } from '@/components/Upcoming';
import { flowCard } from '@/components/useFlow';
import { Body, Button, Card, Icon, type IconName, Muted, useIsDesktop, useIsWide, usePalette } from '@/components/ui';
import { font, radius, size, space } from '@/constants/theme';
import { checksToday } from '@/lib/care';
import { useChecks } from '@/lib/careStore';
import { tca } from '@/lib/careText';
import { cgmTrend, isSensorId } from '@/lib/cgm';
import { useCgm, useGlucoseEntries } from '@/lib/cgmStore';
import { tripItems } from '@/lib/consume';
import { tde } from '@/lib/designText';
import { classify, formatGlucose, latest, trend } from '@/lib/diabetes';
import { useDiabetes } from '@/lib/diabetesStore';
import { dueChapters, dueSteps, localDay } from '@/lib/goals';
import { useGoals } from '@/lib/goalsStore';
import { num, t, ttoday } from '@/lib/i18n';
import { sortLists } from '@/lib/lists';
import { useLists } from '@/lib/listsStore';
import { sortByUrgency, status } from '@/lib/predict';
import { useSee } from '@/lib/useSee';
import { isPouchReminder } from '@/lib/pouches';
import { CHECK_IN, needsAttention } from '@/lib/reminders';
import { useResolvedReminders } from '@/lib/remindersStore';
import { useStore } from '@/lib/store';
import type { TodayBlock } from '@/lib/todayLayout';
import { tto } from '@/lib/todayText';
import { dueToday } from '@/lib/workout';

const tx = tde.tiles;

/** One fact and its colour. `none`: nothing to open in place, the page is the way. */
type Fact = { icon: IconName; value: string; sub?: string; color?: string; href: string; none?: boolean; chart?: ReactNode };
const go = (href: string) => router.navigate(href as Href);

/** Small tiles two to a row (four on a wide screen); the glucose, with its curve, and an odd last one take the width. */
export function Tiles({ blocks }: { blocks: TodayBlock[] }) {
  return (
    <View testID="today-tiles" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
      {blocks.map((b) => (
        <Tile key={b} block={b} />
      ))}
    </View>
  );
}

/** One fact; the rest is a tap away. A tile always shows, so that the page keeps its shape. */
function Tile({ block }: { block: TodayBlock }) {
  const c = usePalette();
  // Four across on a computer, but two in Today's half column of a large window.
  const desk = useIsDesktop();
  const wide = useIsWide();
  const { icon, value, sub, color, href, chart } = FACT[block]();
  return (
    <Pressable
      {...flowCard}
      testID={`tile-${block}`}
      accessibilityRole="link"
      accessibilityLabel={[ttoday.blocks[block], value, sub].filter(Boolean).join(', ')}
      onPress={() => go(href)}
      style={({ pressed }) => ({ flexDirection: 'row', gap: space.md, flexGrow: 1, flexBasis: chart ? '100%' : desk && !wide ? '22%' : '45%', minWidth: 0, minHeight: 92, padding: space.md, borderRadius: radius.lg, borderWidth: 1, borderColor: c.line, backgroundColor: pressed ? c.bgMuted : c.surface, boxShadow: c.shadowCard })}>
      <View style={{ flex: chart ? 2 : 1, minWidth: 0, gap: 2 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 'auto' }}>
          <Icon name={icon} size={16} color={c.muted} />
          <Muted numberOfLines={1} style={{ flex: 1, fontSize: 13 }}>{tto.short[block] ?? ttoday.blocks[block]}</Muted>
        </View>
        <Body numberOfLines={1} style={{ fontFamily: font.display, fontSize: chart ? 28 : 20, lineHeight: chart ? 34 : 27, color: color ?? c.ink }}>{value}</Body>
        <Muted numberOfLines={1} style={{ fontSize: 13 }}>{sub ?? '\u00a0'}</Muted>
      </View>
      {chart ? <View aria-hidden style={{ flex: 3, minWidth: 0, justifyContent: 'center' }}>{chart}</View> : null}
    </Pressable>
  );
}

/** One line per block in a single card. A tap opens the block right under its line; with nothing to show there, it opens the page. */
export function Lines({ blocks, full }: { blocks: TodayBlock[]; full: (b: TodayBlock) => ReactNode }) {
  const [open, setOpen] = useState<TodayBlock | null>(null);
  const at = open ? blocks.indexOf(open) : -1;
  const card = (list: TodayBlock[]) => (
    <Card style={{ padding: 0, overflow: 'hidden' }}>
      {list.map((b, i) => (
        <Line key={b} block={b} first={!i} open={b === open} onToggle={() => setOpen(b === open ? null : b)} />
      ))}
    </Card>
  );
  return (
    <View testID="today-lines" style={{ gap: space.md }}>
      {card(at < 0 ? blocks : blocks.slice(0, at + 1))}
      {open && at >= 0 ? (
        <Fragment key={open}>
          <Opened block={open} full={full} />
          {at < blocks.length - 1 ? card(blocks.slice(at + 1)) : null}
        </Fragment>
      ) : null}
    </View>
  );
}

/** The block itself, and the way to its page. Gone once its last thing is done. */
function Opened({ block, full }: { block: TodayBlock; full: (b: TodayBlock) => ReactNode }) {
  const { href, none } = FACT[block]();
  if (none) return null;
  return (
    <View testID="today-line-open" style={{ gap: space.md }}>
      {full(block)}
      <Button compact variant="ghost" icon="arrow-forward" label={tto.open(ttoday.blocks[block])} onPress={() => go(href)} style={{ alignSelf: 'flex-start' }} />
    </View>
  );
}

function Line({ block, first, open, onToggle }: { block: TodayBlock; first: boolean; open: boolean; onToggle: () => void }) {
  const c = usePalette();
  const { icon, value, sub, color, href, none } = FACT[block]();
  return (
    <Pressable
      testID={`line-${block}`}
      accessibilityRole={none ? 'link' : 'button'}
      accessibilityLabel={[ttoday.blocks[block], value, sub].filter(Boolean).join(', ')}
      {...(none ? {} : { 'aria-expanded': open })}
      onPress={none ? () => go(href) : onToggle}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: size.tap + 4, paddingHorizontal: space.md, borderTopWidth: first ? 0 : 1, borderTopColor: c.line, backgroundColor: pressed || (open && !none) ? c.accentSoft : 'transparent' })}>
      <Icon name={icon} size={20} color={c.accentText} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Body numberOfLines={1} style={{ fontSize: 15, lineHeight: 20 }}>{tto.short[block] ?? ttoday.blocks[block]}</Body>
        {sub ? <Muted numberOfLines={1} style={{ fontSize: 12, lineHeight: 16 }}>{sub}</Muted> : null}
      </View>
      <Body numberOfLines={1} style={{ flexShrink: 0, maxWidth: '45%', fontFamily: font.textMedium, fontSize: 15, color: color ?? c.ink }}>{value}</Body>
      <Icon name={none ? 'chevron-forward' : open ? 'chevron-up' : 'chevron-down'} size={16} color={c.muted} />
    </Pressable>
  );
}

function useGlucose(): Fact {
  const c = usePalette();
  const entries = useGlucoseEntries();
  const readings = useCgm((s) => s.readings);
  const settings = useDiabetes((s) => s.settings);
  const now = useNow();
  const last = latest(entries, 'glucose');
  if (!last) return { icon: 'water-outline', value: '—', sub: tx.noReading, href: '/follow' };
  const arrow = isSensorId(last.id) ? cgmTrend(readings, last.at) : trend(entries, last);
  const recent = entries.filter((e) => e.kind === 'glucose' && now.getTime() - Date.parse(e.at) < 24 * 3_600_000).length;
  return {
    icon: 'water-outline',
    value: `${num(formatGlucose(last.value, settings.unit))}${arrow ? ` ${TREND_ARROW[arrow]}` : ''}`,
    sub: t.ago(Math.max(0, Math.floor((now.getTime() - Date.parse(last.at)) / 60_000))),
    color: rangeColor(c, classify(last.value, settings)),
    href: '/follow',
    chart: recent > 1 ? <GlucoseChart entries={entries} settings={settings} now={now} bare={66} /> : undefined,
  };
}

function useCareFact(): Fact {
  const now = useNow(60_000).getTime();
  const last = checksToday(useChecks(), now)[0];
  const mood = last?.values.mood;
  return { icon: 'happy-outline', value: last ? (mood ? tca.moods[mood - 1] : tx.done) : tx.todo, sub: tx.today, href: last ? `/check?id=${last.id}` : '/check' };
}

function useReminderFact(): Fact {
  const c = usePalette();
  const list = useResolvedReminders().filter((r) => needsAttention(r) && r.preset !== CHECK_IN && !isPouchReminder(r));
  const late = list.some((r) => r.state === 'overdue');
  return { icon: 'alarm-outline', value: list.length ? tx.left(list.length) : tx.none, sub: list[0] ? (late ? `${t.overdue} · ${list[0].title}` : list[0].title) : tx.today, color: late ? c.warn : undefined, href: '/plan', none: !list.length };
}

function usePharmacy(): Fact {
  const items = useStore((s) => s.items);
  const entries = useDiabetes((s) => s.entries);
  const moves = useStore((s) => s.moves);
  const list = useLists((s) => s.lists.find((l) => l.kind === 'pharmacy')?.id);
  const lines = tripItems(items, entries, moves, Date.now());
  return { icon: 'medkit-outline', value: lines.length ? tx.buy(lines.length) : tx.fine, sub: lines[0]?.item.name, href: list ? `/lists/${list}` : '/groceries' };
}

function useWorkout(): Fact {
  const lists = useLists((s) => s.lists);
  const entries = useLists((s) => s.entries);
  const due = sortLists(lists).filter((l) => dueToday(l, entries, Date.now()));
  return { icon: 'barbell-outline', value: due.length ? due[0].name : tx.none, sub: due.length ? tx.todo : tx.today, href: due.length ? `/lists/${due[0].id}` : '/groceries', none: !due.length };
}

function useGoalFact(): Fact {
  const goals = useGoals((s) => s.goals);
  const steps = useGoals((s) => s.steps);
  const due = dueSteps(goals, steps, localDay());
  return { icon: 'flag-outline', value: due.length ? tx.steps(due.length) : tx.none, sub: due[0]?.title ?? tx.today, href: '/plan?tab=goals', none: !due.length && !dueChapters(goals, steps, localDay()).length };
}

function useStockFact(): Fact {
  const c = usePalette();
  const items = useStore((s) => s.items);
  const entries = useDiabetes((s) => s.entries);
  const moves = useStore((s) => s.moves);
  const see = useSee();
  const sorted = sortByUrgency(items, Date.now(), see).filter((i) => status(see(i)).level !== 'ok');
  const later = upcomingLines(items, entries, moves, new Set(sorted.map((i) => i.id)));
  const n = new Set([...sorted.map((i) => i.id), ...later.map((l) => l.item.id)]).size;
  return { icon: 'cube-outline', value: n ? tx.items(n) : tx.fine, sub: (sorted[0] ?? later[0]?.item)?.name, color: sorted.some((i) => status(see(i)).level === 'now') ? c.danger : undefined, href: '/stock' };
}

const FACT: Record<TodayBlock, () => Fact> = { glucose: useGlucose, care: useCareFact, reminders: useReminderFact, pharmacy: usePharmacy, workout: useWorkout, goals: useGoalFact, stock: useStockFact };
