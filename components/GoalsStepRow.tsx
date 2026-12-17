import { useEffect, useState } from 'react';
import { Platform, Pressable, TextInput, View } from 'react-native';
import { accentOf, PriorityMark, ProgressBar, whenLabel } from '@/components/GoalsBits';
import { usePersonColorsContext } from '@/components/PersonColors';
import { PostponeSheet, StepSheet } from '@/components/GoalsSheets';
import { TimerControl } from '@/components/GoalsTimer';
import { Body, Button, Icon, inputLook, Mono, Row, usePalette } from '@/components/ui';
import { font, radius, size, space } from '@/constants/theme';
import { num, tg } from '@/lib/i18n';
import { type Accent, dueState, isStepDone, parseAmount, POSTPONED_SHOWN, type Step } from '@/lib/goals';
import { useGoals } from '@/lib/goalsStore';

type Props = { step: Step; accent?: Accent; today: string; siblings: Step[] };

/**
 * One step: the control acts in place (tick, pick a stop, −/+, type the
 * number); the text opens the details sheet; a dated step gets a postpone button.
 */
export function StepRow({ step, accent, today, siblings }: Props) {
  const c = usePalette();
  const [sheet, setSheet] = useState<'details' | 'postpone' | null>(null);
  const done = isStepDone(step);
  const state = dueState(step, today);
  const meta = [
    step.due && !done ? whenLabel(step, today) : '',
    step.kind === 'slider' && step.stops ? step.stops[Math.min(step.stop ?? 0, step.stops.length - 1)] : '',
    (step.postponed ?? 0) >= POSTPONED_SHOWN ? tg.postponed(step.postponed!) : '',
  ].filter(Boolean);

  return (
    <View testID="goal-step" style={{ borderBottomWidth: 1, borderBottomColor: c.line, paddingVertical: space.xs, gap: space.xs }}>
      <Row style={{ gap: space.sm, alignItems: 'flex-start' }}>
        {step.kind === 'check' && <CheckBox step={step} accent={accent} onPatch={(p) => useGoals.getState().editStep(step.id, p)} />}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={tg.details(step.title)}
          onPress={() => setSheet('details')}
          style={{ flex: 1, minHeight: size.icon, justifyContent: 'center', gap: 2, paddingLeft: step.kind === 'check' ? 0 : space.xs }}>
          <Row style={{ gap: 6, alignItems: 'baseline' }}>
            <Body style={[{ flexShrink: 1 }, done && { color: c.muted, textDecorationLine: 'line-through' }]}>{step.title}</Body>
            <PriorityMark priority={step.priority} />
          </Row>
          {meta.length > 0 && (
            <Mono style={{ fontSize: 12, color: state === 'overdue' && !done ? c.warn : c.muted }}>
              {step.remind && step.due && !done ? '◷ ' : ''}
              {meta.join(' · ')}
            </Mono>
          )}
          {step.note ? (
            <Mono numberOfLines={1} style={{ fontSize: 12, color: c.muted }}>
              {step.note}
            </Mono>
          ) : null}
        </Pressable>
        {step.due && !done && (
          <Button compact variant="ghost" icon="arrow-redo-outline" accessibilityLabel={tg.postponeTo(step.title)} onPress={() => setSheet('postpone')} />
        )}
      </Row>
      <StepControl
        step={step}
        accent={accent}
        onPatch={(p) => useGoals.getState().editStep(step.id, p)}
      />

      <StepSheet step={step} siblings={siblings} open={sheet === 'details'} onClose={() => setSheet(null)} onPostpone={() => setSheet('postpone')} />
      <PostponeSheet step={step} open={sheet === 'postpone'} onClose={() => setSheet(null)} />
    </View>
  );
}

type Act = { step: Step; accent?: Accent; readOnly?: boolean; onPatch: (patch: Partial<Step>) => void };

/** The tick of a checkbox step. */
export function CheckBox({ step, accent, readOnly, onPatch }: Act) {
  const c = usePalette();
  const people = usePersonColorsContext();
  const tint = (people.active && step.done ? people.colorOf(step.doneBy) : undefined) ?? accentOf(c, accent);
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked: !!step.done, disabled: readOnly }}
      aria-checked={!!step.done}
      accessibilityLabel={step.title}
      disabled={readOnly}
      onPress={() => onPatch({ done: !step.done })}
      hitSlop={4}
      style={{ width: size.icon, height: size.icon, alignItems: 'center', justifyContent: 'center' }}>
      <Icon name={step.done ? 'checkmark-circle' : 'ellipse-outline'} size={26} color={step.done ? tint : c.muted} />
    </Pressable>
  );
}

/** The stops, counter or number of a step; nothing for a checkbox. */
export function StepControl(p: Act) {
  if (p.step.kind === 'slider') return <Stops {...p} />;
  if (p.step.kind === 'counter') return <Counter {...p} />;
  if (p.step.kind === 'number') return <NumberInput {...p} />;
  if (p.step.kind === 'timer') return <TimerControl {...p} />;
  return null;
}

/** Named stops on a thin track: tap one. A radio group for screen readers. */
function Stops({ step, accent, readOnly, onPatch }: Act) {
  const c = usePalette();
  const stops = step.stops ?? [];
  const n = stops.length;
  if (n < 2) return null;
  const at = Math.min(Math.max(step.stop ?? 0, 0), n - 1);
  const color = accentOf(c, accent);
  const people = usePersonColorsContext();
  // Each reached stop in the colour of whoever reached it.
  const stopColor = (i: number) => (people.active && i > 0 ? people.colorOf(step.stopBy?.[i]) : undefined) ?? color;
  const edge = `${50 / n}%` as const;
  return (
    <View accessibilityRole="radiogroup" aria-label={tg.stopOf(step.title)} accessibilityLabel={tg.stopOf(step.title)} style={{ flexDirection: 'row', position: 'relative' }}>
      <View aria-hidden style={{ position: 'absolute', left: edge, right: edge, top: 21, height: 2, backgroundColor: c.bgMuted }} />
      {Array.from({ length: at }, (_, k) => (
        <View key={k} aria-hidden style={{ position: 'absolute', left: `${((k + 0.5) * 100) / n}%`, width: `${100 / n}%`, top: 21, height: 2, backgroundColor: stopColor(k + 1) }} />
      ))}
      {stops.map((label, i) => {
        const on = i === at;
        const reached = i <= at;
        return (
          <Pressable
            key={i}
            accessibilityRole="radio"
            accessibilityState={{ checked: on, disabled: readOnly }}
            aria-checked={on}
            accessibilityLabel={label}
            disabled={readOnly}
            onPress={() => onPatch({ stop: i })}
            style={{ flex: 1, minHeight: size.icon, alignItems: 'center', justifyContent: 'center' }}>
            <View
              style={{
                width: on ? 16 : 12,
                height: on ? 16 : 12,
                borderRadius: 8,
                backgroundColor: reached ? stopColor(i) : c.surface,
                borderWidth: reached ? 0 : 2,
                borderColor: c.lineDefault,
                boxShadow: on ? `0px 0px 0px 3px ${c.bg}` : undefined,
              }}
            />
          </Pressable>
        );
      })}
    </View>
  );
}

/** −  3 / 8  + */
function Counter({ step, accent, readOnly, onPatch }: Act) {
  const c = usePalette();
  const value = step.value ?? 0;
  return (
    <View style={{ gap: space.xs }}>
    <Row style={{ gap: space.xs, paddingLeft: space.xs }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', borderRadius: radius.pill, padding: 2, gap: 2, backgroundColor: c.bgMuted }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={tg.less(step.title)}
          disabled={readOnly || value <= 0}
          onPress={() => onPatch({ value: Math.max(0, value - 1) })}
          style={({ pressed }) => ({ width: size.icon, height: size.icon, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: pressed ? c.line : c.surface, opacity: readOnly || value <= 0 ? 0.5 : 1 })}>
          <Icon name="remove" size={20} color={c.ink} />
        </Pressable>
        <Mono accessibilityLabel={`${value} / ${step.target ?? 0}`} style={{ minWidth: 64, textAlign: 'center', fontFamily: font.monoMedium, fontSize: 16 }}>
          {`${value} / ${step.target ?? 0}`}
        </Mono>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={tg.more(step.title)}
          disabled={readOnly}
          onPress={() => onPatch({ value: value + 1 })}
          style={({ pressed }) => ({ width: size.icon, height: size.icon, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: pressed ? c.line : c.surface, opacity: readOnly ? 0.5 : 1 })}>
          <Icon name="add" size={20} color={c.ink} />
        </Pressable>
      </View>
    </Row>
    <ContribBar step={step} accent={accent} />
    </View>
  );
}

/** Who added what to a counter or number: a thin bar split by contributor. Nothing unless colours are on. */
function ContribBar({ step, accent }: { step: Step; accent?: Accent }) {
  const people = usePersonColorsContext();
  const { colorOf, active } = people;
  if (!active || !step.contrib || !(step.target && step.target > 0)) return null;
  const target = step.target;
  const segs = Object.entries(step.contrib)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([id, v]) => ({ color: colorOf(id), frac: v / target }));
  const credited = segs.reduce((n, x) => n + x.frac, 0);
  const rest = Math.min(1, (step.value ?? 0) / target) - credited;
  return (
    <View style={{ paddingHorizontal: space.xs }}>
      <ProgressBar value={Math.min(1, (step.value ?? 0) / target)} accent={accent} height={6} segments={[...segs, ...(rest > 1e-9 ? [{ frac: rest }] : [])]} />
    </View>
  );
}

/** [ 4,5 ] / 10 km: saved on Enter or leaving the field. */
function NumberInput({ step, accent, readOnly, onPatch }: Act) {
  const c = usePalette();
  const shown = num(step.value ?? 0);
  const [text, setText] = useState(shown);
  const [focused, setFocused] = useState(false);
  // Follows changes from elsewhere (sync, the sheet) while not typing.
  useEffect(() => {
    if (!focused) setText(shown);
  }, [shown, focused]);
  const commit = () => {
    const n = parseAmount(text);
    if (n === undefined) setText(shown);
    else if (n !== step.value) onPatch({ value: n });
  };
  return (
    <View style={{ gap: space.xs }}>
    <Row style={{ gap: space.sm, paddingLeft: space.xs }}>
      <TextInput
        value={text}
        onChangeText={setText}
        editable={!readOnly}
        onFocus={() => setFocused(true)}
        onBlur={() => {
          setFocused(false);
          commit();
        }}
        onSubmitEditing={commit}
        accessibilityLabel={tg.valueOf(step.title)}
        keyboardType="decimal-pad"
        inputMode="decimal"
        enterKeyHint="done"
        selectTextOnFocus
        style={[
          { width: 96, minHeight: size.icon, borderWidth: 1, borderRadius: radius.md, paddingHorizontal: space.md, fontFamily: font.mono, fontSize: 16, textAlign: 'right' },
          inputLook(c, focused),
          Platform.OS === 'web' && ({ outlineStyle: 'none' } as object),
        ]}
      />
      <Mono style={{ color: c.muted, fontSize: 15 }}>{`/ ${num(step.target ?? 0)}${step.unit ? ` ${step.unit}` : ''}`}</Mono>
    </Row>
    <ContribBar step={step} accent={accent} />
    </View>
  );
}
