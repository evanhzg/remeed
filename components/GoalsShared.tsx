import { type Href, router } from 'expo-router';
import { View } from 'react-native';
import { PriorityMark, ProgressBar, whenLabel } from '@/components/GoalsBits';
import { GoalMark } from '@/components/ItemIcon';
import { CheckBox, StepControl } from '@/components/GoalsStepRow';
import { PeopleLegend, PersonColorsProvider, usePersonColors } from '@/components/PersonColors';
import { Body, Button, Card, Eyebrow, Mono, Muted, Row, usePalette } from '@/components/ui';
import { font, space } from '@/constants/theme';
import { attribute } from '@/lib/attribution';
import { canWrite, type Share, threadKey, threadPath } from '@/lib/circle';
import { type Goal, goalProgress, groupSteps, isStepDone, localDay, sortGoals, type Step, stepsOf, withDone } from '@/lib/goals';
import { tcircle, tgc, tgs } from '@/lib/i18n';
import { numberOf } from '@/lib/outline';

type Props = { owner: string; me: string; share: Share; goals: Goal[]; steps: Step[]; write: (store: string, id: string, value: Record<string, unknown>) => Promise<void> };

/** Someone's shared goals in the circle view: editors act on the steps, viewers read. */
export function SharedGoals({ owner, me, share, goals, steps, write }: Props) {
  const c = usePalette();
  const editor = canWrite(share, 'step');
  const today = localDay();
  const shown = sortGoals(goals.filter((g) => g.shared && !g.archived));

  const act = (step: Step, patch: Partial<Step>) => {
    const now = Date.now();
    // What I did is credited to me, in my colour.
    void write('step', step.id, { ...step, ...withDone(step, { ...patch, ...attribute(step, patch, me) }, now), updatedAt: now });
  };

  return (
    <Card style={{ gap: space.md }} testID="owner-goals">
      <Eyebrow>{tgs.cardTitle}</Eyebrow>
      {shown.length === 0 && <Muted>{tgs.none}</Muted>}
      {shown.map((g) => (
        <SharedGoal key={g.id} owner={owner} me={me} goal={g} steps={stepsOf(steps, g.id)} editor={editor} today={today} act={act} />
      ))}
    </Card>
  );
}

function SharedGoal({ owner, me, goal: g, steps: own, editor, today, act }: { owner: string; me: string; goal: Goal; steps: Step[]; editor: boolean; today: string; act: (step: Step, patch: Partial<Step>) => void }) {
  const c = usePalette();
  const colors = usePersonColors({ owner, viewer: me, steps: own, shared: true });
  return (
    <View style={{ gap: space.xs }}>
      <Row style={{ gap: space.sm }}>
        <GoalMark goal={g} />
        <Body style={{ flex: 1, fontSize: 17 }}>{g.title}</Body>
        <PriorityMark priority={g.priority} />
        <Button
          compact
          variant="ghost"
          icon="chatbubbles-outline"
          accessibilityLabel={`${tcircle.discussion} · ${g.title}`}
          onPress={() => router.push(threadPath(owner, threadKey('goal', g.id), g.title) as Href)}
        />
      </Row>
      {g.note ? <Muted>{g.note}</Muted> : null}
      <ProgressBar value={goalProgress(own)} accent={g.accent} segments={colors.bar(own)} />
      <PeopleLegend value={colors} />
      <PersonColorsProvider value={colors}>
        {groupSteps(own, g.groupBy === 'chapter' ? 'chapter' : 'all', today, g.chapters).map((group, gi) => (
        <View key={group.key || '_'}>
        {g.groupBy === 'chapter' && <Body style={{ fontFamily: font.textMedium, paddingTop: space.sm }}>{group.key ? `${gi + 1}  ${group.key}` : tgc.noChapter}</Body>}
        {group.steps.map((s, i) => (
          <View key={s.id} style={{ gap: space.xs, paddingVertical: space.xs, borderBottomWidth: 1, borderBottomColor: c.line }}>
            <Row style={{ gap: space.sm }}>
              {s.kind === 'check' && <CheckBox step={s} accent={g.accent} readOnly={!editor} onPatch={(p) => act(s, p)} />}
              <View style={{ flex: 1 }}>
                <Body style={isStepDone(s) && { color: c.muted, textDecorationLine: 'line-through' }}>{`${numberOf(g.groupBy === 'chapter' && group.key ? gi : undefined, i)}  ${s.title}`}</Body>
                {s.due && !isStepDone(s) ? <Mono style={{ fontSize: 13, color: c.muted }}>{whenLabel(s, today)}</Mono> : null}
                {s.kind === 'slider' && s.stops ? <Mono style={{ fontSize: 13, color: c.muted }}>{s.stops[Math.min(s.stop ?? 0, s.stops.length - 1)]}</Mono> : null}
              </View>
            </Row>
            <StepControl step={s} accent={g.accent} readOnly={!editor} onPatch={(p) => act(s, p)} />
          </View>
        ))}
        </View>
        ))}
      </PersonColorsProvider>
    </View>
  );
}
