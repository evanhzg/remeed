import { View } from 'react-native';
import { ProgressBar, Segments } from '@/components/GoalsBits';
import { StepRow } from '@/components/GoalsStepRow';
import { Eyebrow, Mono, Row, usePalette } from '@/components/ui';
import { space } from '@/constants/theme';
import { type Accent, type GroupMode, GROUP_MODES, groupSteps, type Priority, type Step, type StepGroup, type TimeBucket } from '@/lib/goals';
import { tgc } from '@/lib/i18n';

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
export function GroupedSteps({ steps, mode, onMode, accent, today }: { steps: Step[]; mode: GroupMode; onMode: (m: GroupMode) => void; accent?: Accent; today: string }) {
  const c = usePalette();
  const groups = groupSteps(steps, mode, today);
  return (
    <View style={{ gap: space.md }}>
      {steps.length > 1 && (
        <View style={{ gap: space.xs }}>
          <Eyebrow>{tgc.group}</Eyebrow>
          <Segments options={GROUP_MODES.map((k) => ({ key: k, label: tgc.modes[k] }))} value={mode} onChange={onMode} />
        </View>
      )}
      {mode === 'chapter' && !steps.some((s) => s.chapter) && steps.length > 0 && <Mono style={{ color: c.muted, fontSize: 13 }}>{tgc.emptyChapters}</Mono>}
      {groups.map((g) => (
        <View key={g.key || '_'} testID="step-group" style={{ gap: space.xs }}>
          {mode !== 'all' && (
            <View style={{ gap: 6 }}>
              <Row style={{ justifyContent: 'space-between' }}>
                <Eyebrow>{groupLabel(g, mode)}</Eyebrow>
                <Mono style={{ color: c.muted, fontSize: 13 }}>{`${tgc.groupDone(g.done, g.steps.length)} · ${Math.round(g.progress * 100)} %`}</Mono>
              </Row>
              <ProgressBar value={g.progress} accent={accent} />
            </View>
          )}
          <View>
            {g.steps.map((s) => (
              <StepRow key={s.id} step={s} accent={accent} today={today} siblings={steps} />
            ))}
          </View>
        </View>
      ))}
    </View>
  );
}
