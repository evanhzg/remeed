import { type Href, router } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { GoalCard } from '@/components/GoalCard';
import { GoalsSharedWithMe } from '@/components/GoalsSharedWithMe';
import { useOwnPersonColors } from '@/components/PersonColors';
import { AccentPicker } from '@/components/GoalsBits';
import { Grid, GridToggle } from '@/components/Tinted';
import { Button, Card, Empty, Eyebrow, Field, Row } from '@/components/ui';
import { space } from '@/constants/theme';
import { tg } from '@/lib/i18n';
import { type Accent, addDays, type Goal, goalProgress, localDay, sortGoals, stepsOf } from '@/lib/goals';
import { useGoals, useGoalsReady } from '@/lib/goalsStore';
import { tplan } from '@/lib/planText';
import { usePlanView } from '@/lib/planView';
import { type Stage, stageOf } from '@/lib/tint';

const STAGES: Stage[] = ['doing', 'todo', 'done'];

/** Plan → Objectifs: one card per goal, by how far it is, finished ones folded away. */
export function GoalsPanel({ adding: addParam }: { adding?: boolean }) {
  const ready = useGoalsReady();
  const goals = useGoals((s) => s.goals);
  const steps = useGoals((s) => s.steps);
  const grid = usePlanView((s) => !!s.grid.goals);
  const [adding, setAdding] = useState(!!addParam);
  const [showDone, setShowDone] = useState(false);
  if (!ready) return null;
  const active = sortGoals(goals.filter((g) => !g.archived));
  // What is under way first, then what waits, then what is there and only needs closing.
  const groups = STAGES.map((stage) => ({ stage, goals: active.filter((g) => stageOf(goalProgress(stepsOf(steps, g.id))) === stage) })).filter((g) => g.goals.length > 0);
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
      {groups.map((g, i) => (
        <View key={g.stage} testID={`goals-${g.stage}`} style={{ gap: space.sm, marginTop: i ? space.sm : 0 }}>
          <Row style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: space.sm }}>
            <Eyebrow>{`${tplan.stages[g.stage]} · ${g.goals.length}`}</Eyebrow>
            {i === 0 && <GridToggle what="goals" />}
          </Row>
          <Cards goals={g.goals} grid={grid} />
        </View>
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
          {showDone && <Cards goals={finished} grid={grid} />}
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

function OwnGoal({ goal, tile }: { goal: Goal; tile: boolean }) {
  const all = useGoals((s) => s.steps);
  const steps = useMemo(() => stepsOf(all, goal.id), [all, goal.id]);
  const colors = useOwnPersonColors(steps, goal.shared);
  return <GoalCard testID="goal-card" goal={goal} steps={steps} segments={colors.bar(steps)} href={`/goals/${goal.id}`} tile={tile} />;
}

/** Goals one under the other, or side by side. */
function Cards({ goals, grid }: { goals: Goal[]; grid: boolean }) {
  const cards = goals.map((g) => <OwnGoal key={g.id} goal={g} tile={grid} />);
  return grid ? <Grid>{cards}</Grid> : <View style={{ gap: space.sm }}>{cards}</View>;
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
