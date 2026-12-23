import { useState } from 'react';
import { View } from 'react-native';
import { fmtDay, ProgressBar, Segments } from '@/components/GoalsBits';
import { ChapterHeader, ChapterSheet } from '@/components/GoalsChapters';
import { StepRow } from '@/components/GoalsStepRow';
import { Reorder } from '@/components/Reorder';
import { Button, Eyebrow, Mono, Muted, Row, usePalette } from '@/components/ui';
import { space } from '@/constants/theme';
import { foldKey, useChapterFold } from '@/lib/chapterFold';
import { chapterList, type Goal, type GroupMode, GROUP_MODES, groupSteps, type Priority, type Step, type StepGroup, type TimeBucket } from '@/lib/goals';
import { useGoals } from '@/lib/goalsStore';
import { tfl } from '@/lib/flowText';
import { tgc, tgd, tst } from '@/lib/i18n';
import { numberOf, sectionsOf } from '@/lib/outline';

/** A group's heading: its chapter name, time bucket or priority. */
export function groupLabel(g: StepGroup, mode: GroupMode): string {
  if (mode === 'chapter') return g.key || tgc.noChapter;
  if (mode === 'time') return tgc.time[g.key as TimeBucket];
  if (mode === 'priority') return tgc.priority[g.key as Priority];
  return '';
}

/**
 * A goal's steps, as one list or split into sub-groups (chapters, by time, by
 * priority), each with its own progress bar under the goal's global one.
 */
export function GroupedSteps({ goal, steps, mode, onMode, today, canEdit = true }: { goal: Goal; steps: Step[]; mode: GroupMode; onMode: (m: GroupMode) => void; today: string; canEdit?: boolean }) {
  const c = usePalette();
  const accent = goal.accent;
  const groups = groupSteps(steps, mode, today, goal.chapters);
  const folded = useChapterFold((s) => s.folded);
  const [editing, setEditing] = useState<string | null | undefined>(undefined);
  const [ordering, setOrdering] = useState(false);
  // Only the list and the chapters have an order of their own to change.
  const canOrder = canEdit && (mode === 'all' || mode === 'chapter') && (steps.length > 1 || groups.length > 1);
  const reordering = ordering && canOrder;
  const named = groups.filter((g) => g.key).map((g) => g.key);
  const keys = groups.map((g) => foldKey(goal.id, g.key));
  const allFolded = keys.length > 0 && keys.every((k) => folded[k]);
  const tools = canOrder || (mode === 'chapter' && !reordering);
  return (
    <View style={{ gap: space.lg }}>
      {/* How the steps are shown, and what to do with them: one quiet line of icons. */}
      {(steps.length > 1 || tools) && (
        <View style={{ gap: space.xs }}>
          {steps.length > 1 && <Segments options={GROUP_MODES.map((k) => ({ key: k, label: tgc.modes[k] }))} value={mode} onChange={onMode} />}
          {tools && (
            // The steps start right under it: the line of icons is their heading, not a gap.
            <Row style={{ gap: 2, marginBottom: -space.md }}>
              <View style={{ flex: 1 }}>
                <Eyebrow>{tfl.steps}</Eyebrow>
              </View>
              {mode === 'chapter' && !reordering && canEdit && <Button compact variant="ghost" icon="add" accessibilityLabel={tgd.addChapter} onPress={() => setEditing(null)} />}
              {mode === 'chapter' && !reordering && (
                <Button compact variant="ghost" icon={allFolded ? 'chevron-expand' : 'chevron-collapse'} accessibilityLabel={allFolded ? tgd.unfoldAll : tgd.foldAll} disabled={!groups.length} onPress={() => useChapterFold.getState().setAll(keys, !allFolded)} />
              )}
              {canOrder &&
                (reordering ? (
                  <Button compact icon="checkmark" label={tst.reorderDone} onPress={() => setOrdering(false)} />
                ) : (
                  <Button compact variant="ghost" icon="swap-vertical" accessibilityLabel={tst.reorder} onPress={() => setOrdering(true)} />
                ))}
            </Row>
          )}
        </View>
      )}
      {mode === 'chapter' && !steps.some((s) => s.chapter) && !goal.chapters?.length && steps.length > 0 && <Mono style={{ color: c.muted, fontSize: 13 }}>{tgc.emptyChapters}</Mono>}
      {reordering && (
        <View style={{ gap: space.sm }}>
          <Muted style={{ fontSize: 13 }}>{tst.reorderHint}</Muted>
          <Reorder
            sections={mode === 'chapter' ? sectionsOf(steps, chapterList(goal.chapters, steps).map((x) => x.name)) : [{ key: '', ids: steps.map((s) => s.id) }]}
            label={(id) => steps.find((s) => s.id === id)?.title ?? ''}
            noSection={tgc.noChapter}
            onChange={(next) => useGoals.getState().arrange(goal.id, next, mode === 'all')}
          />
        </View>
      )}
      {!reordering && groups.map((g, gi) => {
        const isFolded = mode === 'chapter' && !!folded[foldKey(goal.id, g.key)];
        return (
        <View key={g.key || '_'} testID="step-group" style={{ gap: space.xs }}>
          {mode === 'chapter' && (
            <ChapterHeader
              group={g}
              n={g.key ? gi + 1 : undefined}
              folded={isFolded}
              accent={accent}
              today={today}
              onToggle={() => useChapterFold.getState().toggle(foldKey(goal.id, g.key))}
              onEdit={canEdit && g.key ? () => setEditing(g.key) : undefined}
            />
          )}
          {mode !== 'all' && mode !== 'chapter' && (
            <View style={{ gap: 6 }}>
              <Row style={{ justifyContent: 'space-between' }}>
                <Eyebrow>{groupLabel(g, mode)}</Eyebrow>
                <Mono style={{ color: c.muted, fontSize: 13 }}>{`${tgc.groupDone(g.done, g.steps.length)} · ${Math.round(g.progress * 100)} %`}</Mono>
              </Row>
              <ProgressBar value={g.progress} accent={accent} height={3} />
            </View>
          )}
          {g.marks?.map((m) => (
            <Mono key={m.name} testID="chapter-mark" style={{ color: g.key === 'late' ? c.warn : c.muted, fontSize: 13 }}>
              {`▸ ${tgd.mark(m.name)} · ${fmtDay(m.due, today)}`}
            </Mono>
          ))}
          {!isFolded && (
            <View style={{ gap: 6 }}>
              {g.steps.map((s, i) => (
                <StepRow key={s.id} step={s} n={mode === 'chapter' ? numberOf(g.key ? gi : undefined, i) : mode === 'all' ? numberOf(undefined, i) : undefined} accent={accent} today={today} siblings={mode === 'chapter' ? g.steps : steps} />
              ))}
              {mode === 'chapter' && g.key && g.steps.length === 0 && <Mono style={{ color: c.muted, fontSize: 13 }}>{tgd.noneYet}</Mono>}
            </View>
          )}
        </View>
        );
      })}
      <ChapterSheet goal={goal} name={editing ?? null} siblings={named} open={editing !== undefined} onClose={() => setEditing(undefined)} />
    </View>
  );
}
