import { type Href, router } from 'expo-router';
import { Pressable, View } from 'react-native';
import { AccentDot, whenLabel } from '@/components/GoalsBits';
import { Body, Button, Eyebrow, Mono, Row, usePalette } from '@/components/ui';
import { size, space } from '@/constants/theme';
import { tg } from '@/lib/i18n';
import { dueState, dueSteps, localDay } from '@/lib/goals';
import { useGoals } from '@/lib/goalsStore';

/** Today: up to 3 goal steps due today or late; nothing when there are none. */
export function GoalsToday() {
  const c = usePalette();
  const goals = useGoals((s) => s.goals);
  const steps = useGoals((s) => s.steps);
  const today = localDay();
  const due = dueSteps(goals, steps, today).slice(0, 3);
  if (due.length === 0) return null;
  const open = () => router.navigate('/plan?tab=goals' as Href);
  return (
    <View testID="today-steps" style={{ gap: space.xs }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Eyebrow>{tg.todayTitle}</Eyebrow>
        <Button compact variant="ghost" icon="chevron-forward" accessibilityLabel={tg.goals} onPress={open} />
      </Row>
      {due.map((s) => {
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
                {goal.title}
              </Mono>
            </View>
            <Mono style={{ fontSize: 12, color: late ? c.warn : c.muted }}>{whenLabel(s, today)}</Mono>
          </Pressable>
        );
      })}
    </View>
  );
}
