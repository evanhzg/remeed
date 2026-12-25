import { type Href, router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { Chip } from '@/components/diabetes';
import { useOptions } from '@/components/Meals';
import { Button, Eyebrow, Muted, Row, usePalette } from '@/components/ui';
import { space } from '@/constants/theme';
import { useHasDiabetes } from '@/lib/careStore';
import { defaultTag, type Entry, formatGlucose, type InsulinType } from '@/lib/diabetes';
import { useDiabetes, useDiabetesReady } from '@/lib/diabetesStore';
import { num, t } from '@/lib/i18n';
import { doseLimit, doseToConfirm, type Escalation, escalation, isLow } from '@/lib/medSafety';
import { tsafety } from '@/lib/safetyText';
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
  const low = drafts.some((d) => d.kind === 'glucose' && isLow(d.value, settings));
  const level = drafts.filter((d) => d.kind === 'glucose').map((d) => escalation(d.value, settings))[0];
  const undo = () => {
    ids.forEach((id) => useDiabetes.getState().remove(id));
    if (low) useDiabetes.getState().clearRecheck();
  };
  return { low, level, undo };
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

export type QuickSaved = { text: string; low: boolean; level?: Escalation; undo: () => void };

/**
 * Above a chat field: what is being typed, read as a health note, to save in one's own log
 * (the message isn't sent), or a usual meal whose name is being typed.
 */
export function QuickChips({ text, onSaved }: { text: string; onSaved: (s: QuickSaved) => void }) {
  const has = useHasDiabetes();
  const c = usePalette();
  const ready = useDiabetesReady();
  const settings = useDiabetes((s) => s.settings);
  const { usual, recent } = useUsualMeals();
  const bolus = useDiabetes((s) => s.bolus);
  // The big dose tapped once: a second tap on the same entry saves it.
  const [armed, setArmed] = useState('');
  if (!has || !ready) return null;

  const q = parseQuickLog(text, settings);
  const save = (drafts: Draft[], note?: string) => {
    const { low, level, undo } = saveEntries(drafts, note);
    onSaved({ text: t.quickLog.saved(drafts.map(draftText).join(' · ')), low, level, undo });
  };
  const saveButton = (drafts: Draft[], note?: string) => {
    const big = doseToConfirm(drafts, bolus);
    const key = JSON.stringify(drafts);
    if (big !== undefined && armed === key) {
      // "Change" comes last, where the first button was: a double tap saves nothing.
      const limit = num(doseLimit(bolus));
      return (
        <View key={key} testID="chat-confirm-dose" style={{ gap: space.xs, alignItems: 'flex-start' }}>
          <Muted style={{ color: c.warn }}>{bolus.updatedAt ? tsafety.overMax(limit) : tsafety.overUsual(limit)}</Muted>
          <Button compact variant="soft" icon="checkmark" label={tsafety.saveDose(num(big))} onPress={() => save(drafts, note)} />
          <Button compact icon="create-outline" label={tsafety.changeDose} onPress={() => setArmed('')} />
        </View>
      );
    }
    const label = t.quickLog.save(drafts.map(draftText).join(' · '));
    return <Button key={key} compact variant="soft" icon="checkmark" label={label} onPress={() => (big !== undefined ? setArmed(key) : save(drafts, note))} />;
  };
  let body = null;
  if (q.status === 'ok') {
    body = saveButton(q.drafts, q.note);
  } else if (q.status === 'ask') {
    const drafts = q.drafts;
    body = (
      <>
        <Muted style={{ fontSize: 13 }}>{t.quickLog.ask[q.reason]}</Muted>
        <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
          {drafts ? (
            (['rapid', 'basal'] as const).map((type: InsulinType) => {
              const typed = drafts.map((d) => (d.kind === 'insulin' && !d.insulin ? { ...d, insulin: type } : d));
              return saveButton(typed, q.note);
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
