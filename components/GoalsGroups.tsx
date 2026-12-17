import { useState } from 'react';
import { View } from 'react-native';
import { fmtDay, ProgressBar, Segments } from '@/components/GoalsBits';
import { ChapterHeader, ChapterSheet } from '@/components/GoalsChapters';
import { StepRow } from '@/components/GoalsStepRow';
import { Button, Eyebrow, Mono, Row, usePalette } from '@/components/ui';
import { space } from '@/constants/theme';
import { foldKey, useChapterFold } from '@/lib/chapterFold';
import { type Goal, type GroupMode, GROUP_MODES, groupSteps, type Priority, type Step, type StepGroup, type TimeBucket } from '@/lib/goals';
import { tgc, tgd } from '@/lib/i18n';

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
  const named = groups.filter((g) => g.key).map((g) => g.key);
  const keys = groups.map((g) => foldKey(goal.id, g.key));
  const allFolded = keys.length > 0 && keys.every((k) => folded[k]);
  return (
    <View style={{ gap: space.md }}>
      {steps.length > 1 && (
        <View style={{ gap: space.xs }}>
          <Eyebrow>{tgc.group}</Eyebrow>
          <Segments options={GROUP_MODES.map((k) => ({ key: k, label: tgc.modes[k] }))} value={mode} onChange={onMode} />
        </View>
      )}
      {mode === 'chapter' && !steps.some((s) => s.chapter) && !goal.chapters?.length && steps.length > 0 && <Mono style={{ color: c.muted, fontSize: 13 }}>{tgc.emptyChapters}</Mono>}
      {mode === 'chapter' && (
        <Row style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
          <Button compact variant="soft" icon={allFolded ? 'chevron-expand' : 'chevron-collapse'} label={allFolded ? tgd.unfoldAll : tgd.foldAll} disabled={!groups.length} onPress={() => useChapterFold.getState().setAll(keys, !allFolded)} />
          {canEdit && <Button compact variant="ghost" icon="add" label={tgd.addChapter} onPress={() => setEditing(null)} />}
        </Row>
      )}
      {groups.map((g) => {
        const isFolded = mode === 'chapter' && !!folded[foldKey(goal.id, g.key)];
        return (
        <View key={g.key || '_'} testID="step-group" style={{ gap: space.xs }}>
          {mode === 'chapter' && (
            <ChapterHeader
              group={g}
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
              <ProgressBar value={g.progress} accent={accent} />
            </View>
          )}
          {g.marks?.map((m) => (
            <Mono key={m.name} testID="chapter-mark" style={{ color: g.key === 'late' ? c.warn : c.muted, fontSize: 13 }}>
              {`▸ ${tgd.mark(m.name)} · ${fmtDay(m.due, today)}`}
            </Mono>
          ))}
          {!isFolded && (
            <View>
              {g.steps.map((s) => (
                <StepRow key={s.id} step={s} accent={accent} today={today} siblings={steps} />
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
