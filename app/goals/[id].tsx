import { type Href, router, useLocalSearchParams } from 'expo-router';
import { type ComponentRef, useMemo, useRef, useState } from 'react';
import { TextInput, View } from 'react-native';
import { AccentDot, AccentPicker, fmtDay, PriorityMark, PriorityPicker, ProgressBar, Segments } from '@/components/GoalsBits';
import { StepRow } from '@/components/GoalsStepRow';
import { DateField } from '@/components/Reminders';
import { Button, Card, Field, Mono, Muted, Row, Screen, Title, usePalette } from '@/components/ui';
import { font, radius, size, space } from '@/constants/theme';
import { t, tg, ts } from '@/lib/i18n';
import {
  type Accent, type Goal, goalProgress, isDay, isStepDone, kindDefaults, localDay, MAX_STOPS, MIN_STOPS, parseAmount, parseStops, type Priority,
  type StepKind, STEP_KINDS, stepsOf,
} from '@/lib/goals';
import { useGoals, useGoalsReady } from '@/lib/goalsStore';

export default function GoalScreen() {
  const c = usePalette();
  const { id, add } = useLocalSearchParams<{ id: string; add?: string }>();
  const ready = useGoalsReady();
  const goal = useGoals((s) => s.goals.find((g) => g.id === id));
  const all = useGoals((s) => s.steps);
  const steps = useMemo(() => stepsOf(all, id), [all, id]);
  const [editing, setEditing] = useState(false);
  const today = localDay();

  const back = () => (router.canGoBack() ? router.back() : router.replace('/plan?tab=goals' as Href));
  if (!ready) return null;
  if (!goal) {
    return (
      <Screen>
        <Button variant="ghost" icon="arrow-back" accessibilityLabel={ts.back} onPress={back} style={{ alignSelf: 'flex-start' }} />
        <Muted>{tg.missing}</Muted>
      </Screen>
    );
  }
  const done = steps.filter(isStepDone).length;
  const allDone = steps.length > 0 && done === steps.length;

  return (
    <Screen>
      <Row style={{ justifyContent: 'space-between' }}>
        <Button variant="ghost" icon="arrow-back" accessibilityLabel={ts.back} onPress={back} />
        <Button variant="ghost" icon="ellipsis-horizontal" accessibilityLabel={tg.options(goal.title)} aria-expanded={editing} onPress={() => setEditing(!editing)} />
      </Row>

      <View style={{ gap: space.sm }}>
        <Row style={{ gap: space.sm, alignItems: 'center' }}>
          <AccentDot accent={goal.accent} size={12} />
          <Title numberOfLines={3} style={{ flexShrink: 1, fontSize: 30, lineHeight: 36 }}>
            {goal.title}
          </Title>
          <PriorityMark priority={goal.priority} />
        </Row>
        {goal.note ? <Muted>{goal.note}</Muted> : null}
        <ProgressBar value={goalProgress(steps)} accent={goal.accent} />
        <Mono style={{ color: c.muted, fontSize: 13 }}>
          {[tg.steps(done, steps.length), goal.target ? tg.by(fmtDay(goal.target, today)) : ''].filter(Boolean).join(' · ')}
        </Mono>
      </View>

      {editing && <GoalEditor goal={goal} onClose={() => setEditing(false)} />}

      {goal.archived ? (
        <Button variant="soft" icon="refresh" label={tg.unarchive} onPress={() => useGoals.getState().archiveGoal(goal.id, false)} style={{ alignSelf: 'flex-start' }} />
      ) : allDone ? (
        <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
          <Muted>{tg.allDone}</Muted>
          <Button compact variant="soft" icon="checkmark-done" label={tg.archive} onPress={() => useGoals.getState().archiveGoal(goal.id, true)} />
        </Row>
      ) : null}

      <View>
        {steps.map((s) => (
          <StepRow key={s.id} step={s} accent={goal.accent} today={today} siblings={steps} />
        ))}
      </View>

      {!goal.archived && <AddStep goalId={goal.id} autoFocus={add === '1'} />}
    </Screen>
  );
}

/** Title first; the kind and its few numbers only when needed. Keeps the keyboard up. */
function AddStep({ goalId, autoFocus }: { goalId: string; autoFocus: boolean }) {
  const c = usePalette();
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const [title, setTitle] = useState('');
  const [kind, setKind] = useState<StepKind>('check');
  const [stops, setStops] = useState(tg.defaultStops.join(', '));
  const [target, setTarget] = useState('');
  const [unit, setUnit] = useState('');
  const parsedStops = parseStops(stops);
  const parsedTarget = parseAmount(target);
  const ok =
    !!title.trim() &&
    (kind !== 'slider' || !!parsedStops) &&
    (kind === 'check' || kind === 'slider' || (parsedTarget !== undefined && parsedTarget > 0));

  const submit = () => {
    if (!ok) return;
    const fields = kindDefaults(kind, parsedStops ?? tg.defaultStops);
    useGoals.getState().addStep(goalId, {
      ...fields,
      title,
      kind,
      ...(kind === 'counter' ? { target: Math.max(1, Math.round(parsedTarget!)) } : {}),
      ...(kind === 'number' ? { target: parsedTarget, unit: unit.trim() || undefined } : {}),
    });
    setTitle('');
    input.current?.focus();
  };

  return (
    <View style={{ gap: space.sm }}>
      <Row style={{ gap: space.sm }}>
        <TextInput
          ref={input}
          value={title}
          onChangeText={setTitle}
          onSubmitEditing={submit}
          submitBehavior="submit"
          {...({ blurOnSubmit: false } as object)}
          autoFocus={autoFocus}
          enterKeyHint="done"
          accessibilityLabel={tg.addStep}
          placeholder={tg.addStepPlaceholder}
          placeholderTextColor={c.muted}
          style={{ flex: 1, minWidth: 0, minHeight: size.tap, borderWidth: 1, borderColor: c.lineDefault, borderRadius: radius.md, paddingHorizontal: space.md, fontFamily: font.text, fontSize: 17, color: c.ink, backgroundColor: c.surface }}
        />
        <Button icon="add" accessibilityLabel={t.add} disabled={!ok} onPress={submit} />
      </Row>
      <Segments options={STEP_KINDS.map((k) => ({ key: k, label: tg.kinds[k] }))} value={kind} onChange={setKind} />
      {kind === 'slider' && (
        <View style={{ gap: 6 }}>
          <Row>
            <Field label={tg.stops} value={stops} onChangeText={setStops} />
          </Row>
          <Muted style={{ fontSize: 13, color: parsedStops ? c.muted : c.warn }}>{tg.stopsHint(MIN_STOPS, MAX_STOPS)}</Muted>
        </View>
      )}
      {(kind === 'counter' || kind === 'number') && (
        <Row style={{ alignItems: 'flex-end' }}>
          <Field label={tg.target} value={target} onChangeText={setTarget} onSubmitEditing={submit} keyboardType="decimal-pad" inputMode="decimal" placeholder={kind === 'counter' ? '5' : '10'} style={{ minWidth: 0 }} />
          {kind === 'number' && <Field label={tg.unit} value={unit} onChangeText={setUnit} onSubmitEditing={submit} placeholder="km" />}
        </Row>
      )}
    </View>
  );
}

/** Title, note, colour, priority, target date; mark done; delete (second tap). */
function GoalEditor({ goal, onClose }: { goal: Goal; onClose: () => void }) {
  const [title, setTitle] = useState(goal.title);
  const [note, setNote] = useState(goal.note ?? '');
  const [accent, setAccent] = useState<Accent>(goal.accent);
  const [priority, setPriority] = useState<Priority>(goal.priority ?? 'none');
  const [target, setTarget] = useState(goal.target ?? '');
  const [armed, setArmed] = useState(false);
  const { editGoal, archiveGoal, removeGoal } = useGoals.getState();
  const save = () => {
    editGoal(goal.id, {
      title,
      note: note.trim() || undefined,
      accent,
      priority: priority === 'none' ? undefined : priority,
      target: isDay(target) ? target : undefined,
    });
    onClose();
  };
  return (
    <Card style={{ gap: space.lg }}>
      <Row>
        <Field label={tg.title} value={title} onChangeText={setTitle} />
      </Row>
      <Row>
        <Field label={tg.note} value={note} onChangeText={setNote} multiline />
      </Row>
      <AccentPicker value={accent} onChange={setAccent} />
      <PriorityPicker value={priority} onChange={setPriority} />
      <Row style={{ alignItems: 'flex-end', flexWrap: 'wrap' }}>
        <DateField label={tg.targetDate} value={target} onChange={setTarget} />
        {target ? <Button compact variant="ghost" icon="close" label={tg.noDate} onPress={() => setTarget('')} /> : null}
      </Row>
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
          onPress={() => {
            if (!armed) return setArmed(true);
            removeGoal(goal.id);
            router.replace('/plan?tab=goals' as Href);
          }}
        />
        <Button compact icon="checkmark" label={tg.save} disabled={!title.trim()} onPress={save} />
      </Row>
    </Card>
  );
}
