import { type Href, router } from 'expo-router';
import { Pressable, View } from 'react-native';
import { playPath } from '@/components/Routine';
import { Body, Icon, Mono, usePalette } from '@/components/ui';
import { radius, size, space } from '@/constants/theme';
import { two } from '@/lib/i18n';
import { sortLists } from '@/lib/lists';
import { useLists } from '@/lib/listsStore';
import { blocksOf, buildPlan, dueToday, estimateSec, exercisesOf } from '@/lib/workout';
import { useRun } from '@/lib/workoutStore';

/** Today: the workout under way, and the ones planned for today that aren't done yet. */
export function WorkoutToday() {
  const c = usePalette();
  const lists = useLists((s) => s.lists);
  const entries = useLists((s) => s.entries);
  const run = useRun((s) => s.run);
  const due = sortLists(lists).filter((l) => l.id !== run?.listId && dueToday(l, entries, Date.now()));
  const rows = [
    ...(run ? [{ id: run.listId, name: run.name, sub: two.underWay, href: playPath(run.listId) }] : []),
    ...due.map((l) => {
      const items = exercisesOf(entries, l.id);
      return { id: l.id, name: l.name, sub: `${two.planned} · ${two.facts(items.length, Math.max(1, Math.round(estimateSec(buildPlan(blocksOf(l.chapters, items))) / 60)))}`, href: `/lists/${l.id}` as Href };
    }),
  ];
  if (!rows.length) return null;
  return (
    <View testID="today-workouts" style={{ gap: space.sm }}>
      {rows.map((r) => (
        <Pressable
          key={r.id}
          accessibilityRole="link"
          onPress={() => router.push(r.href)}
          style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 64, paddingHorizontal: space.lg, borderRadius: radius.lg, backgroundColor: pressed ? c.bgMuted : c.accentSoft })}>
          <Icon name="barbell-outline" size={22} color={c.accentText} />
          <View style={{ flex: 1, gap: 2 }}>
            <Body numberOfLines={1}>{r.name}</Body>
            <Mono numberOfLines={1} style={{ fontSize: 13, color: c.ink2 }}>{r.sub}</Mono>
          </View>
          <View style={{ width: size.icon, height: size.icon, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: c.accent }}>
            <Icon name="play" size={18} color={c.onAccent} />
          </View>
        </Pressable>
      ))}
    </View>
  );
}
