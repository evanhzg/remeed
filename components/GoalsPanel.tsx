import { type Href, router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { GoalsSharedWithMe } from '@/components/GoalsSharedWithMe';
import { useOwnPersonColors } from '@/components/PersonColors';
import { AccentPicker, PriorityMark, ProgressBar, fmtDay, whenLabel } from '@/components/GoalsBits';
import { GoalMark } from '@/components/ItemIcon';
import { Body, Button, Card, Empty, Field, Icon, Mono, Row, usePalette } from '@/components/ui';
import { size, space } from '@/constants/theme';
import { tg } from '@/lib/i18n';
import { type Accent, addDays, dueState, type Goal, goalProgress, isStepDone, localDay, nextDue, sortGoals, stepsOf } from '@/lib/goals';
import { useGoals, useGoalsReady } from '@/lib/goalsStore';

/** Plan → Objectifs: one card per goal, finished ones folded away. */
export function GoalsPanel({ adding: addParam }: { adding?: boolean }) {
  const ready = useGoalsReady();
  const goals = useGoals((s) => s.goals);
  const [adding, setAdding] = useState(!!addParam);
  const [showDone, setShowDone] = useState(false);
  if (!ready) return null;
  const active = sortGoals(goals.filter((g) => !g.archived));
  const finished = goals.filter((g) => g.archived).sort((a, b) => (b.archivedAt ?? 0) - (a.archivedAt ?? 0));

  return (
    <View style={{ gap: space.sm }}>
      {goals.length === 0 && !adding && (
        <Empty
          icon="flag-outline"
          scene="flag"
          title={tg.noGoals}
          hint={tg.emptyHint}
          action={
            <Row style={{ flexWrap: 'wrap', gap: space.sm, justifyContent: 'center' }}>
              <Button icon="add" label={tg.newGoal} onPress={() => setAdding(true)} />
              <Button variant="soft" icon="sparkles-outline" label={tg.tryExample} onPress={createExample} />
            </Row>
          }
        />
      )}
      {active.map((g) => (
        <GoalCard key={g.id} goal={g} />
      ))}
      {adding ? (
        <NewGoal onClose={() => setAdding(false)} />
      ) : goals.length > 0 ? (
        <Button variant="soft" icon="add" label={tg.newGoal} onPress={() => setAdding(true)} />
      ) : null}
      {finished.length > 0 && (
        <View style={{ gap: space.sm }}>
          <Button
            compact
            variant="ghost"
            icon={showDone ? 'chevron-down' : 'chevron-forward'}
            label={tg.finished(finished.length)}
            aria-expanded={showDone}
            onPress={() => setShowDone(!showDone)}
            style={{ alignSelf: 'flex-start' }}
          />
          {showDone && finished.map((g) => <GoalCard key={g.id} goal={g} />)}
        </View>
      )}
      <GoalsSharedWithMe />
    </View>
  );
}

function NewGoal({ onClose }: { onClose: () => void }) {
  const [title, setTitle] = useState('');
  const [accent, setAccent] = useState<Accent>('blue');
  const create = () => {
    if (!title.trim()) return;
    const id = useGoals.getState().addGoal(title, accent);
    onClose();
    router.push(`/goals/${id}?add=1` as Href);
  };
  return (
    <Card style={{ gap: space.md }}>
      <Row>
        <Field label={tg.title} value={title} onChangeText={setTitle} onSubmitEditing={create} autoFocus enterKeyHint="done" />
      </Row>
      <AccentPicker value={accent} onChange={setAccent} />
      <Row style={{ justifyContent: 'flex-end' }}>
        <Button compact variant="ghost" label={tg.cancel} onPress={onClose} />
        <Button compact icon="checkmark" label={tg.create} disabled={!title.trim()} onPress={create} />
      </Row>
    </Card>
  );
}

function GoalCard({ goal }: { goal: Goal }) {
  const c = usePalette();
  const all = useGoals((s) => s.steps);
  const steps = useMemo(() => stepsOf(all, goal.id), [all, goal.id]);
  const colors = useOwnPersonColors(steps, goal.shared);
  const done = steps.filter(isStepDone).length;
  const today = localDay();
  const next = goal.archived ? undefined : nextDue(steps);
  const late = next && dueState(next, today) === 'overdue';
  const facts = [tg.steps(done, steps.length), goal.target ? tg.by(fmtDay(goal.target, today)) : ''].filter(Boolean).join(' · ');

  return (
    <Card testID="goal-card" style={{ padding: 0, opacity: goal.archived ? 0.7 : 1 }}>
      <Pressable
        accessibilityRole="link"
        accessibilityLabel={`${goal.title}, ${facts}`}
        onPress={() => router.push(`/goals/${goal.id}` as Href)}
        style={({ pressed }) => ({ padding: space.lg, gap: space.sm, minHeight: size.tap, borderRadius: 20, backgroundColor: pressed ? c.bgSubtle : 'transparent' })}>
        <Row style={{ gap: space.sm }}>
          <GoalMark goal={goal} />
          <Body numberOfLines={2} style={{ flex: 1, fontSize: 17 }}>
            {goal.title}
          </Body>
          <PriorityMark priority={goal.priority} />
          <Icon name="chevron-forward" size={18} color={c.muted} />
        </Row>
        <ProgressBar value={goalProgress(steps)} accent={goal.accent} segments={colors.bar(steps)} />
        <Mono style={{ color: c.muted, fontSize: 12 }}>{facts}</Mono>
        {next && (
          <Mono numberOfLines={1} style={{ color: late ? c.warn : c.ink2, fontSize: 12 }}>
            {tg.next(next.title, whenLabel(next, today))}
          </Mono>
        )}
      </Pressable>
    </Card>
  );
}

/** One worked example: a goal with a step of each kind. */
function createExample() {
  const ex = tg.example;
  const { addGoal, addStep } = useGoals.getState();
  const id = addGoal(ex.title, 'sage', { priority: 'normal' });
  addStep(id, { title: ex.book, kind: 'check', done: false, due: addDays(localDay(), 7) });
  addStep(id, { title: ex.papers, kind: 'counter', value: 1, target: 4 });
  addStep(id, { title: ex.savings, kind: 'number', value: 150, target: 600, unit: ex.savingsUnit });
  addStep(id, { title: ex.suitcase, kind: 'slider', stops: ex.suitcaseStops, stop: 0 });
  router.push(`/goals/${id}` as Href);
}
