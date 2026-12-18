import { type Href, router } from 'expo-router';
import { View } from 'react-native';
import { Chip } from '@/components/diabetes';
import { useOptions } from '@/components/Meals';
import { Button, Eyebrow, Muted, Row } from '@/components/ui';
import { space } from '@/constants/theme';
import { useHasDiabetes } from '@/lib/careStore';
import { classify, defaultTag, type Entry, formatGlucose, type InsulinType } from '@/lib/diabetes';
import { useDiabetes, useDiabetesReady } from '@/lib/diabetesStore';
import { num, t } from '@/lib/i18n';
import { useMeals } from '@/lib/mealsStore';
import { type Draft, parseQuickLog } from '@/lib/quickLog';
import { useToast } from '@/lib/toast';
import { matchMeals, type UsualMeal, usualMeals } from '@/lib/usualMeals';

export function useUsualMeals() {
  const entries = useDiabetes((s) => s.entries);
  return usualMeals(entries, useOptions());
}

/** Saves to the person's own log, all at one moment; returns how to take it back. */
export function saveEntries(drafts: readonly Draft[], note?: string, at = new Date(), tag = defaultTag(at)) {
  const { add, settings } = useDiabetes.getState();
  add(drafts.map((d): Omit<Entry, 'id'> => ({ at: at.toISOString(), kind: d.kind, value: d.value, insulin: d.insulin, tag, note })));
  const ids = useDiabetes.getState().entries.slice(0, drafts.length).map((e) => e.id);
  const range = drafts.filter((d) => d.kind === 'glucose').map((d) => classify(d.value, settings))[0];
  const low = range === 'low' || range === 'veryLow';
  const undo = () => {
    ids.forEach((id) => useDiabetes.getState().remove(id));
    if (low) useDiabetes.getState().clearRecheck();
  };
  return { low, undo };
}

/** One tap on a usual meal: its carbs under its name, with "undo". */
export function logMeal(m: UsualMeal, at?: Date, tag?: Entry['tag']) {
  const { undo } = saveEntries([{ kind: 'carbs', value: m.carbs }], m.name, at, tag);
  if (m.optionId) useMeals.getState().markUsed([m.optionId], new Date().toISOString());
  return { text: t.quickLog.saved(mealLabel(m)), undo };
}

export const toastMeal = ({ text, undo }: { text: string; undo: () => void }) => useToast.getState().show({ text, action: t.quickLog.undo, onUndo: undo });

export const mealLabel = (m: { name: string; carbs: number }) => `${m.name} · ${num(m.carbs)} g`;

/** "Vos habituels" and the recent ones, on the log screen. */
export function UsualMeals({ onPick }: { onPick: (m: UsualMeal) => void }) {
  const { usual, recent } = useUsualMeals();
  const group = (title: string, list: UsualMeal[]) =>
    list.length ? (
      <View style={{ gap: space.sm }}>
        <Eyebrow>{title}</Eyebrow>
        <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
          {list.map((m) => (
            <Chip key={m.key} label={mealLabel(m)} accessibilityLabel={t.quickLog.log(mealLabel(m))} onPress={() => onPick(m)} />
          ))}
        </Row>
      </View>
    ) : null;
  return (
    <>
      {group(t.quickLog.usual, usual)}
      {group(t.quickLog.recent, recent)}
    </>
  );
}

export function draftText(d: Draft) {
  const { settings } = useDiabetes.getState();
  if (d.kind === 'glucose') return `${t.glucose} ${num(formatGlucose(d.value, settings.unit))} ${settings.unit}`;
  if (d.kind === 'carbs') return `${t.carbs} ${num(d.value)} g`;
  return `${num(d.value)} U${d.insulin ? ` ${(d.insulin === 'basal' ? t.basal : t.rapid).toLowerCase()}` : ''}`;
}

export type QuickSaved = { text: string; low: boolean; undo: () => void };

/**
 * Above a chat field: what is being typed, read as a health note, to save in one's own log
 * (the message isn't sent), or a usual meal whose name is being typed.
 */
export function QuickChips({ text, onSaved }: { text: string; onSaved: (s: QuickSaved) => void }) {
  const has = useHasDiabetes();
  const ready = useDiabetesReady();
  const settings = useDiabetes((s) => s.settings);
  const { usual, recent } = useUsualMeals();
  if (!has || !ready) return null;

  const q = parseQuickLog(text, settings);
  const save = (drafts: Draft[], note?: string) => {
    const { low, undo } = saveEntries(drafts, note);
    onSaved({ text: t.quickLog.saved(drafts.map(draftText).join(' · ')), low, undo });
  };
  let body = null;
  if (q.status === 'ok') {
    const label = t.quickLog.save(q.drafts.map(draftText).join(' · '));
    body = <Button compact variant="soft" icon="checkmark" label={label} onPress={() => save(q.drafts, q.note)} />;
  } else if (q.status === 'ask') {
    const drafts = q.drafts;
    body = (
      <>
        <Muted style={{ fontSize: 13 }}>{t.quickLog.ask[q.reason]}</Muted>
        <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
          {drafts ? (
            (['rapid', 'basal'] as const).map((type: InsulinType) => {
              const typed = drafts.map((d) => (d.kind === 'insulin' && !d.insulin ? { ...d, insulin: type } : d));
              return <Button key={type} compact variant="soft" icon="checkmark" label={t.quickLog.save(typed.map(draftText).join(' · '))} onPress={() => save(typed, q.note)} />;
            })
          ) : (
            <Button compact variant="ghost" icon="create-outline" label={t.quickLog.openLog} onPress={() => router.push('/log' as Href)} />
          )}
        </Row>
      </>
    );
  } else {
    const found = matchMeals(text, [...usual, ...recent]);
    if (!found.length) return null;
    body = (
      <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
        {found.map((m) => (
          <Chip
            key={m.key}
            label={t.quickLog.log(mealLabel(m))}
            onPress={() => {
              const s = logMeal(m);
              onSaved({ ...s, low: false });
            }}
          />
        ))}
      </Row>
    );
  }
  return (
    <View testID="quick-log" style={{ gap: space.xs, alignItems: 'flex-start' }}>
      {body}
    </View>
  );
}
