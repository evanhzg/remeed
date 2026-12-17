import { useState } from 'react';
import { Pressable, Switch, View } from 'react-native';
import { dim, fmtDay, Label, PriorityPicker, Segments, Sheet } from '@/components/GoalsBits';
import { DateField } from '@/components/Reminders';
import { Body, Button, Field, Icon, Mono, Muted, Row, usePalette } from '@/components/ui';
import { radius, size, space } from '@/constants/theme';
import { num, tg, tgc, tgd, tgt } from '@/lib/i18n';
import { durationText, parseDuration } from '@/lib/timers';
import {
  chapterList, clearOtherKinds, cleanChapter, isDay, isStepDone, kindDefaults, localDay, MAX_CHAPTER, MAX_STOPS, MIN_STOPS, parseAmount, parseStops, postponeDay, type PostponeChoice, type Priority,
  type Step, type StepKind, STEP_KINDS,
} from '@/lib/goals';
import { useGoals } from '@/lib/goalsStore';

/* ---------- Postpone ---------- */

/** Tomorrow, this weekend, next week, a picked date, or someday (no date). One tap. */
export function PostponeSheet({ step, open, onClose }: { step: Step; open: boolean; onClose: () => void }) {
  return (
    <Sheet open={open} title={step.due ? tg.postponeTo(step.title) : tg.planFor(step.title)} onClose={onClose} testID="postpone-sheet">
      {/* Fresh choices on each opening: today may have changed, and the picked day follows the step. */}
      {open && <PostponeChoices step={step} onClose={onClose} />}
    </Sheet>
  );
}

function PostponeChoices({ step, onClose }: { step: Step; onClose: () => void }) {
  const [picking, setPicking] = useState(false);
  const [picked, setPicked] = useState(step.due ?? '');
  const today = localDay();
  const go = (choice: PostponeChoice, day?: string) => {
    useGoals.getState().postpone(step.id, choice, day);
    onClose();
  };
  const quick: PostponeChoice[] = ['tomorrow', 'weekend', 'nextWeek'];
  return (
    <View>
      {quick.map((choice) => (
        <Choice key={choice} label={tg.choices[choice]} hint={fmtDay(postponeDay(choice, today)!, today)} onPress={() => go(choice)} />
      ))}
      <Choice label={tg.choices.pick} icon={picking ? 'chevron-up' : 'chevron-down'} onPress={() => setPicking(!picking)} />
      {picking && (
        <Row style={{ alignItems: 'flex-end', paddingVertical: space.sm }}>
          <DateField label={tg.dueDate} value={picked} onChange={setPicked} />
          <Button compact icon="checkmark" label={tg.ok} disabled={!isDay(picked)} onPress={() => go('pick', picked)} />
        </Row>
      )}
      {step.due && <Choice label={tg.choices.someday} hint={tg.somedayHint} onPress={() => go('someday')} last />}
    </View>
  );
}

function Choice({ label, hint, icon, onPress, last }: { label: string; hint?: string; icon?: 'chevron-up' | 'chevron-down'; onPress: () => void; last?: boolean }) {
  const c = usePalette();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={hint ? `${label}, ${hint}` : label}
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.md,
        minHeight: size.tap,
        paddingHorizontal: space.sm,
        borderBottomWidth: last ? 0 : 1,
        borderBottomColor: c.line,
        backgroundColor: pressed ? c.bgMuted : 'transparent',
      })}>
      <Body style={{ flex: 1 }}>{label}</Body>
      {hint ? <Mono style={{ color: c.muted, fontSize: 13 }}>{hint}</Mono> : null}
      {icon ? <Icon name={icon} size={18} color={c.muted} /> : null}
    </Pressable>
  );
}

/* ---------- Details ---------- */

type Form = {
  title: string;
  note: string;
  kind: StepKind;
  stops: string;
  value: string;
  target: string;
  unit: string;
  due: string;
  priority: Priority;
  chapter: string;
  remind: boolean;
  duration: string;
};

const formOf = (s: Step): Form => ({
  title: s.title,
  note: s.note ?? '',
  kind: s.kind,
  stops: (s.stops ?? tg.defaultStops).join('\n'),
  value: num(s.value ?? 0),
  target: s.target !== undefined ? num(s.target) : '',
  unit: s.unit ?? '',
  due: s.due ?? '',
  priority: s.priority ?? 'none',
  chapter: s.chapter ?? '',
  remind: !!s.remind,
  duration: durationText(s.durationSec ?? 300),
});

/** Everything about a step: edit, reorder, postpone, delete (second tap). */
export function StepSheet({ step, siblings, open, onClose, onPostpone }: { step: Step; siblings: Step[]; open: boolean; onClose: () => void; onPostpone: () => void }) {
  return (
    <Sheet open={open} title={step.title} onClose={onClose} testID="step-sheet">
      {/* Fresh form on each opening. */}
      {open && <StepForm step={step} siblings={siblings} onClose={onClose} onPostpone={onPostpone} />}
    </Sheet>
  );
}

function StepForm({ step, siblings, onClose, onPostpone }: { step: Step; siblings: Step[]; onClose: () => void; onPostpone: () => void }) {
  const c = usePalette();
  const [f, setF] = useState<Form>(() => formOf(step));
  const [armed, setArmed] = useState(false);
  const chapters = useGoals((g) => g.goals.find((x) => x.id === step.goalId)?.chapters);
  const set = <K extends keyof Form>(k: K) => (v: Form[K]) => setF((x) => ({ ...x, [k]: v }));
  const stops = parseStops(f.stops);
  const target = parseAmount(f.target);
  const needsTarget = f.kind === 'counter' || f.kind === 'number';
  const duration = parseDuration(f.duration);
  const valid = !!f.title.trim() && (f.kind !== 'slider' || !!stops) && (!needsTarget || (target !== undefined && target > 0)) && (f.kind !== 'timer' || duration !== undefined);
  const dirty = JSON.stringify(f) !== JSON.stringify(formOf(step));
  const at = siblings.findIndex((s) => s.id === step.id);
  const { editStep, moveStep, removeStep } = useGoals.getState();

  const changeKind = (kind: StepKind) => {
    const d = kindDefaults(kind, tg.defaultStops);
    setF((x) => ({ ...x, kind, target: x.target || (d.target !== undefined ? String(d.target) : ''), stops: x.stops || tg.defaultStops.join('\n') }));
  };

  const save = () => {
    if (!valid) return;
    const value = parseAmount(f.value) ?? 0;
    const kindFields: Partial<Step> =
      f.kind === 'check'
        ? { done: step.kind === 'check' ? !!step.done : false }
        : f.kind === 'timer'
          ? // A new length starts it over; the same length keeps it running or done.
            step.kind === 'timer' && step.durationSec === duration
            ? { done: !!step.done, durationSec: duration, endsAt: step.endsAt, leftSec: step.leftSec }
            : { done: false, durationSec: duration, endsAt: undefined, leftSec: undefined }
        : f.kind === 'slider'
          ? { stops, stop: step.kind === 'slider' ? Math.min(step.stop ?? 0, stops!.length - 1) : 0 }
          : { value: f.kind === 'counter' ? Math.round(value) : value, target: f.kind === 'counter' ? Math.max(1, Math.round(target!)) : target, unit: f.kind === 'number' ? f.unit.trim() || undefined : undefined };
    editStep(step.id, {
      ...clearOtherKinds(f.kind),
      ...kindFields,
      kind: f.kind,
      title: f.title.trim(),
      note: f.note.trim() || undefined,
      due: isDay(f.due) ? f.due : undefined,
      priority: f.priority === 'none' ? undefined : f.priority,
      chapter: cleanChapter(f.chapter),
      remind: f.remind && isDay(f.due) ? true : undefined,
    });
    onClose();
  };

  return (
    <View style={{ gap: space.lg }}>
      <Row>
        <Field label={tg.title} value={f.title} onChangeText={set('title')} onSubmitEditing={save} />
      </Row>
      <Segments options={STEP_KINDS.map((k) => ({ key: k, label: tg.kinds[k] }))} value={f.kind} onChange={changeKind} />
      {f.kind === 'slider' && (
        <View style={{ gap: 6 }}>
          <Row>
            <Field label={tg.stops} value={f.stops} onChangeText={set('stops')} multiline style={{ minHeight: 112, paddingTop: space.md, textAlignVertical: 'top' }} />
          </Row>
          <Muted style={{ fontSize: 13, color: stops ? c.muted : c.warn }}>{tg.stopsHint(MIN_STOPS, MAX_STOPS)}</Muted>
        </View>
      )}
      {f.kind === 'timer' && (
        <View style={{ gap: 6 }}>
          <Row>
            <Field label={tgt.duration} value={f.duration} onChangeText={set('duration')} />
          </Row>
          <Muted style={{ fontSize: 13, color: duration ? c.muted : c.warn }}>{tgt.durationHint}</Muted>
        </View>
      )}
      {needsTarget && (
        <Row style={{ flexWrap: 'wrap', alignItems: 'flex-end' }}>
          <Field label={tg.value} value={f.value} onChangeText={set('value')} keyboardType="decimal-pad" inputMode="decimal" style={{ minWidth: 0 }} />
          <Field label={tg.target} value={f.target} onChangeText={set('target')} keyboardType="decimal-pad" inputMode="decimal" style={{ minWidth: 0 }} />
          {f.kind === 'number' && <Field label={tg.unit} value={f.unit} onChangeText={set('unit')} placeholder="km" />}
        </Row>
      )}
      <Row>
        <Field label={tg.note} value={f.note} onChangeText={set('note')} multiline />
      </Row>

      <View style={{ gap: space.sm }}>
        <Row style={{ alignItems: 'flex-end', flexWrap: 'wrap' }}>
          <DateField label={tg.dueDate} value={f.due} onChange={set('due')} />
          {f.due ? <Button compact variant="ghost" icon="close" label={tg.noDate} onPress={() => setF((x) => ({ ...x, due: '', remind: false }))} /> : null}
        </Row>
        <Row style={{ justifyContent: 'space-between', minHeight: size.tap }}>
          <View style={{ flex: 1, gap: 2 }}>
            <Body>{tg.remind}</Body>
            <Muted style={{ fontSize: 13 }}>{isDay(f.due) ? tg.remindHint : tg.remindNeedsDate}</Muted>
          </View>
          <Switch
            accessibilityLabel={tg.remind}
            value={f.remind && isDay(f.due)}
            disabled={!isDay(f.due)}
            onValueChange={set('remind')}
            trackColor={{ true: c.accent, false: c.lineDefault }}
            thumbColor={c.surface}
            {...({ activeThumbColor: c.surface } as object)}
          />
        </Row>
        {step.due && !isStepDone(step) ? (
          <Button compact variant="soft" icon="arrow-redo-outline" label={tg.postpone} onPress={onPostpone} style={{ alignSelf: 'flex-start' }} />
        ) : null}
      </View>

      <PriorityPicker value={f.priority} onChange={set('priority')} />

      <ChapterField value={f.chapter} onChange={set('chapter')} existing={chapterList(chapters, siblings).map((x) => x.name)} />

      {siblings.length > 1 && (
        <Row style={{ gap: space.sm }}>
          <Button compact variant="soft" icon="arrow-up" label={tg.up} disabled={at <= 0} onPress={() => moveStep(step.id, -1)} />
          <Button compact variant="soft" icon="arrow-down" label={tg.down} disabled={at >= siblings.length - 1} onPress={() => moveStep(step.id, 1)} />
        </Row>
      )}

      <Row style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: space.sm }}>
        <Button
          compact
          variant="danger"
          icon="trash-outline"
          label={armed ? tg.confirmDelete : tg.delete}
          onPress={() => {
            if (!armed) return setArmed(true);
            onClose();
            removeStep(step.id);
          }}
        />
        <Button compact icon="checkmark" label={tg.save} disabled={!valid || !dirty} onPress={save} style={dim(!valid || !dirty)} />
      </Row>
    </View>
  );
}

/** The step's chapter, from a dropdown of the goal's chapters, "No chapter" and "New chapter…". */
export function ChapterField({ value, onChange, existing }: { value: string; onChange: (v: string) => void; existing: string[] }) {
  const c = usePalette();
  const [open, setOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [draft, setDraft] = useState('');
  const names = value && !existing.includes(value) ? [...existing, value] : existing;
  const pick = (name: string) => {
    onChange(name);
    setOpen(false);
    setCreating(false);
  };
  const create = () => {
    const name = cleanChapter(draft);
    if (!name) return;
    setDraft('');
    pick(name);
  };
  return (
    <View style={{ gap: space.sm }}>
      <Label>{tgd.dropdown}</Label>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={tgd.chosen(value || tgc.noChapter)}
        accessibilityState={{ expanded: open }}
        aria-haspopup="listbox"
        aria-expanded={open}
        onPress={() => setOpen(!open)}
        style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: size.tap, paddingHorizontal: space.md, borderWidth: 1, borderRadius: radius.md, borderColor: c.lineDefault, backgroundColor: c.surface }}>
        <Body style={{ flex: 1, color: value ? c.ink : c.muted }}>{value || tgc.noChapter}</Body>
        <Icon name={open ? 'chevron-up' : 'chevron-down'} size={18} color={c.muted} />
      </Pressable>
      {open && (
        <View accessibilityRole="radiogroup" style={{ borderWidth: 1, borderRadius: radius.md, borderColor: c.line, overflow: 'hidden' }}>
          {['', ...names].map((name) => (
            <Pressable
              key={name || '_'}
              accessibilityRole="radio"
              accessibilityState={{ checked: name === value }}
              aria-checked={name === value}
              accessibilityLabel={name || tgc.noChapter}
              onPress={() => pick(name)}
              style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: size.tap, paddingHorizontal: space.md, borderBottomWidth: 1, borderBottomColor: c.line, backgroundColor: pressed ? c.bgMuted : 'transparent' })}>
              <Body style={{ flex: 1, color: name ? c.ink : c.muted }}>{name || tgc.noChapter}</Body>
              {name === value && <Icon name="checkmark" size={18} color={c.accent} />}
            </Pressable>
          ))}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={tgd.newChapter}
            onPress={() => setCreating(!creating)}
            style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: size.tap, paddingHorizontal: space.md, backgroundColor: pressed ? c.bgMuted : 'transparent' })}>
            <Icon name="add" size={18} color={c.accent} />
            <Body style={{ color: c.accent }}>{tgd.newChapter}</Body>
          </Pressable>
        </View>
      )}
      {open && creating && (
        <Row style={{ alignItems: 'flex-end' }}>
          <Field label={tgd.name} value={draft} onChangeText={setDraft} maxLength={MAX_CHAPTER} onSubmitEditing={create} />
          <Button compact icon="checkmark" label={tg.ok} disabled={!cleanChapter(draft)} onPress={create} />
        </Row>
      )}
    </View>
  );
}
