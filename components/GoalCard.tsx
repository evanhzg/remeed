import { type Href, router } from 'expo-router';
import { Pressable, View } from 'react-native';
import { fmtDay, PriorityMark, ProgressBar, whenLabel } from '@/components/GoalsBits';
import { Disc, Fill } from '@/components/Tinted';
import { Body, Icon, Mono, Row, usePalette } from '@/components/ui';
import { font, space } from '@/constants/theme';
import { dueState, type Goal, goalProgress, isStepDone, localDay, nextDue, type Step } from '@/lib/goals';
import { tg } from '@/lib/i18n';
import { tplan } from '@/lib/planText';
import { stageOf, tintOf } from '@/lib/tint';

type Props = { goal: Goal; steps: Step[]; /** Each person's share, when colours are on. */ segments?: { color?: string; frac: number }[]; href: string; /** In a grid. */ tile?: boolean; testID?: string };

/**
 * A goal on its own colour, which fills the card as its steps are done: plain when nothing is begun,
 * part full while under way, green with a tick once all of it is there.
 */
export function GoalCard({ goal, steps, segments, href, tile, testID }: Props) {
  const c = usePalette();
  const progress = goalProgress(steps);
  const stage = goal.archived ? 'done' : stageOf(progress);
  const tint = tintOf(c, goal.accent);
  const look = { todo: { bg: c.surface, line: tint.line }, doing: { bg: tint.soft, line: tint.line }, done: { bg: c.successSoft, line: c.success } }[stage];
  const today = localDay();
  const next = stage === 'done' ? undefined : nextDue(steps);
  const late = next && dueState(next, today) === 'overdue';
  const facts = [tg.steps(steps.filter(isStepDone).length, steps.length), goal.target ? tg.by(fmtDay(goal.target, today)) : ''].filter(Boolean).join(' · ');
  const pct = Math.round(progress * 100);

  const disc = <Disc icon={stage === 'done' ? 'checkmark' : (goal.icon ?? 'flag-outline')} accent={goal.accent} size={40} color={stage === 'done' ? c.success : undefined} back={stage === 'todo' ? tint.soft : undefined} />;
  const amount = stage === 'doing' ? <Mono style={{ fontFamily: font.monoMedium, fontSize: 17, color: c.ink }}>{tplan.pct(pct)}</Mono> : null;
  const words = (
    <View style={{ flex: tile ? undefined : 1, gap: 3 }}>
      <Row style={{ gap: 6 }}>
        <Body numberOfLines={tile ? 3 : 2} style={{ flexShrink: 1, fontSize: 17, fontFamily: font.textMedium }}>{goal.title}</Body>
        <PriorityMark priority={goal.priority} />
      </Row>
      <Mono style={{ color: c.ink2, fontSize: 12 }}>{facts}</Mono>
      {next && (
        // Late has a ground of its own: it has to be read over the filled part too.
        <Mono numberOfLines={2} style={[{ color: c.ink2, fontSize: 12 }, late && { alignSelf: 'flex-start', color: c.warn, backgroundColor: c.warnSoft, borderRadius: 8, paddingHorizontal: 6, paddingVertical: 2, marginLeft: -2 }]}>
          {tg.next(next.title, whenLabel(next, today))}
        </Mono>
      )}
    </View>
  );
  return (
    <View testID={testID} style={{ flexGrow: 1, borderRadius: 20, borderWidth: 1, borderColor: look.line, backgroundColor: look.bg, overflow: 'hidden' }}>
      {stage === 'doing' && !segments?.length ? <Fill value={progress} color={tint.fill} /> : null}
      <Pressable
        accessibilityRole="link"
        accessibilityLabel={`${goal.title}, ${facts}`}
        onPress={() => router.push(href as Href)}
        style={({ pressed }) => [{ flexGrow: 1, padding: space.md, gap: space.md, opacity: pressed ? 0.75 : 1 }, tile ? { minHeight: 150, justifyContent: 'space-between' } : null]}>
        {tile ? (
          <>
            <Row style={{ justifyContent: 'space-between' }}>
              {disc}
              {amount}
            </Row>
            {words}
          </>
        ) : (
          <Row>
            {disc}
            {words}
            {amount}
            <Icon name="chevron-forward" size={18} color={c.ink2} />
          </Row>
        )}
        {segments?.length && stage === 'doing' ? <ProgressBar value={progress} accent={goal.accent} segments={segments} /> : null}
      </Pressable>
    </View>
  );
}
