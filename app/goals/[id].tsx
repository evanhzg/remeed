import { tic } from '@/lib/iconsText';
import { type Href, router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { DiscussionButton } from '@/components/CircleDiscussion';
import { AddSteps } from '@/components/GoalsAddSteps';
import { GoalSharing } from '@/components/GoalsSharing';
import { GoalShareSheet } from '@/components/GoalsShareSheet';
import { Prop3D } from '@/components/Prop3D';
import { AccentPicker, fmtDay, PriorityMark, PriorityPicker, ProgressBar, Sheet } from '@/components/GoalsBits';
import { PageSummary } from '@/components/Flow';
import { GoalMark, IconField } from '@/components/ItemIcon';
import { GroupedSteps } from '@/components/GoalsGroups';
import { PeopleLegend, PersonColorsProvider, useOwnPersonColors } from '@/components/PersonColors';
import { DateField } from '@/components/Reminders';
import { Chip } from '@/components/diabetes';
import { Body, Button, Card, Field, Muted, PageHeader, Row, SaveBar, Screen } from '@/components/ui';
import { space } from '@/constants/theme';
import { tg, tgs, tgsh } from '@/lib/i18n';
import { type Accent, chapterList, type Goal, goalProgress, isDay, isStepDone, localDay, type Priority, postponeDay, stepsOf } from '@/lib/goals';
import { useGoals, useGoalsReady } from '@/lib/goalsStore';
import { useConfirm } from '@/lib/useConfirm';
import { undoable } from '@/lib/undo';

export default function GoalScreen() {
  const { id, add } = useLocalSearchParams<{ id: string; add?: string }>();
  const ready = useGoalsReady();
  const goal = useGoals((s) => s.goals.find((g) => g.id === id));
  const all = useGoals((s) => s.steps);
  const steps = useMemo(() => stepsOf(all, id), [all, id]);
  const colors = useOwnPersonColors(steps, goal?.shared);
  const [editing, setEditing] = useState(false);
  const [sharing, setSharing] = useState(false);
  const today = localDay();

  const back = () => (router.canGoBack() ? router.back() : router.replace('/plan?tab=goals' as Href));
  if (!ready) return null;
  if (!goal) {
    return (
      <Screen>
        <PageHeader back onClose={back} />
        <Muted>{tg.missing}</Muted>
      </Screen>
    );
  }
  const done = steps.filter(isStepDone).length;
  const allDone = steps.length > 0 && done === steps.length;

  return (
    <Screen>
      <PageHeader
        back
        mark={<GoalMark goal={goal} size={10} />}
        title={goal.title}
        onClose={back}
        right={
          <Row style={{ gap: 0 }}>
            <DiscussionButton kind="goal" id={goal.id} title={goal.title} />
            <Button variant="ghost" icon="ellipsis-horizontal" accessibilityLabel={tg.options(goal.title)} aria-expanded={editing} onPress={() => setEditing(!editing)} />
          </Row>
        }
      />

      <PageSummary
        note={goal.note}
        progress={<ProgressBar value={goalProgress(steps)} accent={goal.accent} segments={colors.bar(steps)} height={4} />}
        facts={[tg.steps(done, steps.length), goal.target ? tg.by(fmtDay(goal.target, today)) : '', goal.shared ? tgs.sharedTag : ''].filter(Boolean).join(' · ')}
        actions={
          <>
            <PriorityMark priority={goal.priority} />
            {!goal.archived && <Button compact variant="ghost" icon="share-outline" accessibilityLabel={tgsh.button} onPress={() => setSharing(true)} />}
          </>
        }>
        <PeopleLegend value={colors} />
      </PageSummary>

      <GoalShareSheet goal={goal} open={sharing} onClose={() => setSharing(false)} />

      <Sheet open={editing} title={goal.title} onClose={() => setEditing(false)} testID="goal-sheet">
        {editing && <GoalEditor goal={goal} onClose={() => setEditing(false)} />}
      </Sheet>

      {goal.archived ? (
        <Button variant="soft" icon="refresh" label={tg.unarchive} onPress={() => useGoals.getState().archiveGoal(goal.id, false)} style={{ alignSelf: 'flex-start' }} />
      ) : allDone ? (
        // The shower of the welcome tour, for the goal that is reached.
        <Card testID="goal-done" style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
          <Prop3D scene="party" size={112} />
          <View style={{ flex: 1, gap: space.sm }}>
            <Body>{tg.allDone}</Body>
            <Button compact variant="soft" icon="checkmark-done" label={tg.archive} onPress={() => useGoals.getState().archiveGoal(goal.id, true)} style={{ alignSelf: 'flex-start' }} />
          </View>
        </Card>
      ) : null}

      <PersonColorsProvider value={colors}>
      <GroupedSteps goal={goal} steps={steps} mode={goal.groupBy ?? 'all'} onMode={(m) => useGoals.getState().editGoal(goal.id, { groupBy: m })} today={today} />
      </PersonColorsProvider>

      {!goal.archived && <AddSteps goalId={goal.id} autoOpen={add === '1'} chapters={chapterList(goal.chapters, steps).map((c) => c.name)} />}
    </Screen>
  );
}

/** Title, note, colour, priority, target date; mark done; delete (second tap). */
function GoalEditor({ goal, onClose }: { goal: Goal; onClose: () => void }) {
  const [title, setTitle] = useState(goal.title);
  const [note, setNote] = useState(goal.note ?? '');
  const [accent, setAccent] = useState<Accent>(goal.accent);
  const [icon, setIcon] = useState(goal.icon);
  const [priority, setPriority] = useState<Priority>(goal.priority ?? 'none');
  const [target, setTarget] = useState(goal.target ?? '');
  const [armed, press] = useConfirm();
  const { editGoal, archiveGoal, removeGoal } = useGoals.getState();
  const dirty = title !== goal.title || note !== (goal.note ?? '') || accent !== goal.accent || icon !== goal.icon || priority !== (goal.priority ?? 'none') || target !== (goal.target ?? '');
  const save = () => {
    editGoal(goal.id, {
      title,
      note: note.trim() || undefined,
      accent,
      icon,
      priority: priority === 'none' ? undefined : priority,
      target: isDay(target) ? target : undefined,
    });
    onClose();
  };
  return (
    <View style={{ gap: space.lg }}>
      <Row>
        <Field label={tg.title} value={title} onChangeText={setTitle} />
      </Row>
      <Row>
        <Field label={tg.note} value={note} onChangeText={setNote} multiline />
      </Row>
      <AccentPicker value={accent} onChange={setAccent} />
      <IconField value={icon} none={{ label: tic.dot, hint: tic.dotHint }} onChange={setIcon} />
      <PriorityPicker value={priority} onChange={setPriority} />
      <GoalSharing goal={goal} />
      <Row style={{ alignItems: 'flex-end', flexWrap: 'wrap' }}>
        <DateField label={tg.targetDate} value={target} onChange={setTarget} />
        {target ? <Button compact variant="ghost" icon="close" label={tg.noDate} onPress={() => setTarget('')} /> : null}
      </Row>
      {!goal.archived && (
        <Row style={{ flexWrap: 'wrap', gap: space.sm, alignItems: 'center' }}>
          <Muted>{tg.postpone}</Muted>
          {(['tomorrow', 'weekend', 'nextWeek'] as const).map((k) => (
            <Chip
              key={k}
              label={tg.choices[k]}
              on={false}
              onPress={() => {
                const before = goal.target;
                editGoal(goal.id, { target: postponeDay(k, localDay()) });
                undoable(tg.choices[k], () => editGoal(goal.id, { target: before }));
                onClose();
              }}
            />
          ))}
        </Row>
      )}
      {!goal.archived && (
        <Button
          compact
          variant="soft"
          icon="checkmark-done"
          label={tg.archive}
          onPress={() => {
            archiveGoal(goal.id, true);
            onClose();
          }}
          style={{ alignSelf: 'flex-start' }}
        />
      )}
      <Row style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: space.sm }}>
        <Button
          compact
          variant="danger"
          icon="trash-outline"
          label={armed ? tg.confirmDelete : tg.deleteGoal}
          onPress={() =>
            press(() => {
              removeGoal(goal.id);
              router.replace('/plan?tab=goals' as Href);
            })
          }
        />
      </Row>
      <SaveBar inline icon="checkmark" onSave={save} disabled={!title.trim() || !dirty} />
    </View>
  );
}
