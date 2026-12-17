import { type Href, router } from 'expo-router';
import { Pressable, View } from 'react-native';
import { AccentDot, whenLabel } from '@/components/GoalsBits';
import { Body, Button, Eyebrow, Mono, Row, usePalette } from '@/components/ui';
import { size, space } from '@/constants/theme';
import { tg, tgd } from '@/lib/i18n';
import { dueChapters, dueState, dueSteps, localDay } from '@/lib/goals';
import { useGoals } from '@/lib/goalsStore';

/** Today: up to 3 goal steps due today or late; nothing when there are none. */
export function GoalsToday() {
  const c = usePalette();
  const goals = useGoals((s) => s.goals);
  const steps = useGoals((s) => s.steps);
  const today = localDay();
  // One line per chapter falling due (not per step), among the steps due: soonest first.
  const lines = [
    ...dueChapters(goals, steps, today).map((ch) => ({ id: `c:${ch.goalId}:${ch.name}`, goalId: ch.goalId, title: tgd.mark(ch.name), sub: tgd.todayLine(goals.find((g) => g.id === ch.goalId)?.title ?? '', ch.left), due: ch.due })),
    ...dueSteps(goals, steps, today).map((s) => ({ id: s.id, goalId: s.goalId, title: s.title, sub: goals.find((g) => g.id === s.goalId)?.title ?? '', due: s.due! })),
  ]
    .sort((a, b) => (a.due < b.due ? -1 : a.due > b.due ? 1 : 0))
    .slice(0, 3);
  if (lines.length === 0) return null;
  const open = () => router.navigate('/plan?tab=goals' as Href);
  return (
    <View testID="today-steps" style={{ gap: space.xs }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Eyebrow>{tg.todayTitle}</Eyebrow>
        <Button compact variant="ghost" icon="chevron-forward" accessibilityLabel={tg.goals} onPress={open} />
      </Row>
      {lines.map((s) => {
        const goal = goals.find((g) => g.id === s.goalId)!;
        const late = dueState(s, today) === 'overdue';
        return (
          <Pressable
            key={s.id}
            accessibilityRole="link"
            onPress={() => router.push(`/goals/${goal.id}` as Href)}
            style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: size.tap, borderBottomWidth: 1, borderBottomColor: c.line }}>
            <AccentDot accent={goal.accent} />
            <View style={{ flex: 1, gap: 2 }}>
              <Body numberOfLines={1}>{s.title}</Body>
              <Mono numberOfLines={1} style={{ fontSize: 12, color: c.muted }}>
                {s.sub}
              </Mono>
            </View>
            <Mono style={{ fontSize: 12, color: late ? c.warn : c.muted }}>{whenLabel({ due: s.due }, today)}</Mono>
          </Pressable>
        );
      })}
    </View>
  );
}
