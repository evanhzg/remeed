import { type Href, router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { AccentDot, whenLabel } from '@/components/GoalsBits';
import { PostponeSheet } from '@/components/GoalsSheets';
import { CheckBox } from '@/components/GoalsStepRow';
import { Body, Button, Eyebrow, Mono, Muted, Row, usePalette } from '@/components/ui';
import { size, space } from '@/constants/theme';
import { tg, tgd } from '@/lib/i18n';
import { dueChapters, dueState, dueSteps, localDay, type Step } from '@/lib/goals';
import { useGoals } from '@/lib/goalsStore';
import { tdose } from '@/lib/doseText';
import { tplan } from '@/lib/planText';
import { undoable } from '@/lib/undo';

const SHOWN = 3;

/** Today: up to 3 goal steps due today or late, ticked or put off from here; nothing when there are none. */
export function GoalsToday() {
  const c = usePalette();
  const goals = useGoals((s) => s.goals);
  const steps = useGoals((s) => s.steps);
  const today = localDay();
  const [later, setLater] = useState<string | null>(null);
  // One line per chapter falling due (not per step), among the steps due: soonest first.
  const lines = [
    ...dueChapters(goals, steps, today).map((ch) => ({ id: `c:${ch.goalId}:${ch.name}`, step: undefined as Step | undefined, goalId: ch.goalId, title: tgd.mark(ch.name), sub: tgd.todayLine(goals.find((g) => g.id === ch.goalId)?.title ?? '', ch.left), due: ch.due })),
    ...dueSteps(goals, steps, today).map((s) => ({ id: s.id, step: s as Step | undefined, goalId: s.goalId, title: s.title, sub: goals.find((g) => g.id === s.goalId)?.title ?? '', due: s.due! })),
  ].sort((a, b) => (a.due < b.due ? -1 : a.due > b.due ? 1 : 0));
  // The sheet keeps its step while it is open, even once it has left Today.
  const putOff = steps.find((s) => s.id === later);
  if (lines.length === 0 && !putOff) return null;
  const open = () => router.navigate('/plan?tab=goals' as Href);
  const tick = (step: Step) => {
    useGoals.getState().editStep(step.id, { done: true });
    undoable(tdose.done(step.title), () => useGoals.getState().editStep(step.id, { done: false }));
  };
  return (
    <View testID="today-steps" style={{ gap: space.xs }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Eyebrow>{tg.todayTitle}</Eyebrow>
        <Button compact variant="ghost" icon="chevron-forward" accessibilityLabel={tg.goals} onPress={open} />
      </Row>
      {lines.slice(0, SHOWN).map((s) => {
        const goal = goals.find((g) => g.id === s.goalId)!;
        const late = dueState({ due: s.due }, today) === 'overdue';
        const step = s.step;
        return (
          <Row key={s.id} testID="today-step" style={{ gap: space.xs, borderBottomWidth: 1, borderBottomColor: c.line }}>
            {/* A counter or a timer is filled in on its goal's page: only a box is ticked here. */}
            {step?.kind === 'check' ? <CheckBox step={step} accent={goal.accent} onPatch={() => tick(step)} /> : <AccentDot accent={goal.accent} />}
            <Pressable accessibilityRole="link" onPress={() => router.push(`/goals/${goal.id}` as Href)} style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: size.tap }}>
              <View style={{ flex: 1, gap: 2 }}>
                <Body numberOfLines={1}>{s.title}</Body>
                <Mono numberOfLines={1} style={{ fontSize: 13, color: c.muted }}>
                  {s.sub}
                </Mono>
              </View>
              <Mono style={{ fontSize: 13, color: late ? c.warn : c.muted }}>{whenLabel({ due: s.due }, today)}</Mono>
            </Pressable>
            {step ? <Button compact variant="ghost" icon="arrow-redo-outline" accessibilityLabel={tg.postponeTo(step.title)} onPress={() => setLater(step.id)} /> : null}
          </Row>
        );
      })}
      {lines.length > SHOWN ? (
        <Pressable accessibilityRole="link" onPress={open} style={{ minHeight: size.tap, justifyContent: 'center' }}>
          <Muted>{tplan.moreSteps(lines.length - SHOWN)}</Muted>
        </Pressable>
      ) : null}
      {putOff ? <PostponeSheet step={putOff} open onClose={() => setLater(null)} /> : null}
    </View>
  );
}
