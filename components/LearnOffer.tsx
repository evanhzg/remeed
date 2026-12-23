import Ionicons from '@expo/vector-icons/Ionicons';
import { useMemo } from 'react';
import { View } from 'react-native';
import { Body, Button, usePalette } from '@/components/ui';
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

/** The first of these reminders with an offer to make: one question at a time on a page, the next once it is answered. */
export function useFirstOffer(list: Reminder[]): string | undefined {
  const moves = useStore((s) => s.moves);
  const entries = useDiabetes((s) => s.entries);
  const declined = useLearnStore((s) => s.prefs?.declined);
  return useMemo(
    () => list.find((r) => r.time && offerFor(r, completions(r, { moves, entries: r.kind === 'basal' ? entries : undefined }), Date.now(), declined?.[r.id]))?.id,
    [list, moves, entries, declined],
  );
}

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
    <View testID="learn-offer" style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs, paddingLeft: space.md, borderRadius: radius.md, backgroundColor: c.bgMuted }}>
      <Ionicons aria-hidden name="sparkles-outline" size={16} color={c.accentText} />
      <Body style={{ fontSize: 13, lineHeight: 18, flex: 1, paddingVertical: space.xs }}>{t.learn.offer(spoken(habit.time), take)}</Body>
      <Button compact variant="ghost" label={t.learn.move} accessibilityLabel={t.learn.moveLabel(r.title, spoken(habit.time))} onPress={move} />
      <Button compact variant="ghost" icon="close" accessibilityLabel={t.learn.no} onPress={() => useLearnStore.getState().decline(r.id, habit, from)} />
    </View>
  );
}
