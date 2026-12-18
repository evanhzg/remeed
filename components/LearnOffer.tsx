import Ionicons from '@expo/vector-icons/Ionicons';
import { useMemo } from 'react';
import { View } from 'react-native';
import { Body, Button, Row, usePalette } from '@/components/ui';
import { radius, space } from '@/constants/theme';
import { useDiabetes } from '@/lib/diabetesStore';
import { t } from '@/lib/i18n';
import { useLearnStore } from '@/lib/learnStore';
import { completions, offerFor } from '@/lib/reminderLearn';
import type { Reminder } from '@/lib/reminders';
import { useReminders } from '@/lib/remindersStore';
import { useStore } from '@/lib/store';
import { useToast } from '@/lib/toast';

/** "9:20", as said: no leading zero. */
const spoken = (time: string) => time.replace(/^0(\d)/, '$1');

/**
 * "Vous le prenez souvent vers 9:20. Déplacer le rappel ?" on a daily reminder done steadily at
 * another time (lib/reminderLearn.ts). Moving changes only its clock time; "Non merci" is kept
 * (settings/learn) until the habit moves on.
 */
export function LearnOffer({ r }: { r: Reminder }) {
  const c = usePalette();
  const moves = useStore((s) => s.moves);
  const entries = useDiabetes((s) => s.entries);
  const declined = useLearnStore((s) => s.prefs?.declined[r.id]);
  const basal = r.kind === 'basal';
  const habit = useMemo(
    () => offerFor(r, completions(r, { moves, entries: basal ? entries : undefined }), Date.now(), declined),
    // The habit only changes with what was done, the reminder's time, or a "Non merci".
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [r.id, r.time, r.enabled, r.everyDays, r.kind, r.preset, r.doneLog, moves, basal ? entries : null, declined],
  );
  if (!habit || !r.time) return null;

  const from = r.time;
  const take = basal || !!r.itemId;
  const move = () => {
    const { update } = useReminders.getState();
    update(r.id, { time: habit.time });
    useToast.getState().show({ text: t.learn.moved(spoken(habit.time)), action: t.learn.undo, onUndo: () => update(r.id, { time: from }) });
  };

  return (
    <View testID="learn-offer" style={{ gap: space.sm, padding: space.md, borderRadius: radius.md, borderWidth: 1, borderColor: c.lineDefault }}>
      <Row style={{ gap: space.sm, alignItems: 'flex-start' }}>
        <Ionicons aria-hidden name="sparkles-outline" size={18} color={c.accentText} style={{ marginTop: 2 }} />
        <Body style={{ fontSize: 14, flex: 1 }}>{t.learn.offer(spoken(habit.time), take)}</Body>
      </Row>
      <Row style={{ gap: space.sm, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
        <Button compact variant="ghost" label={t.learn.no} onPress={() => useLearnStore.getState().decline(r.id, habit, from)} />
        <Button compact variant="soft" icon="time-outline" label={t.learn.move} accessibilityLabel={t.learn.moveLabel(r.title, spoken(habit.time))} onPress={move} />
      </Row>
    </View>
  );
}
