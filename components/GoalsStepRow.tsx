import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { accentOf, PriorityMark, ProgressBar, whenLabel } from '@/components/GoalsBits';
import { usePersonColorsContext } from '@/components/PersonColors';
import { PostponeSheet, StepSheet } from '@/components/GoalsSheets';
import { TimerControl } from '@/components/GoalsTimer';
import { StepperField } from '@/components/StepperField';
import { Fill, useTint } from '@/components/Tinted';
import { Body, Button, Icon, Mono, Row, usePalette } from '@/components/ui';
import { font, radius, size, space } from '@/constants/theme';
import { num, tg, tst, unitFor } from '@/lib/i18n';
import { type Accent, dueState, isStepDone, POSTPONED_SHOWN, type Step, stepProgress } from '@/lib/goals';
import { useGoals } from '@/lib/goalsStore';
import { tplan } from '@/lib/planText';
import { amountInc } from '@/lib/steps';

/** `n`: its number in the list or in its chapter ("2.1"). `siblings`: the steps shown together with it. */
type Props = { step: Step; n?: string; accent?: Accent; today: string; siblings: Step[] };

/**
 * One step: the control acts in place (tick, pick a stop, −/+, type the
 * number); the text opens the details sheet; a dated step gets a postpone button.
 */
export function StepRow({ step, n, accent, today, siblings }: Props) {
  const c = usePalette();
  const [sheet, setSheet] = useState<'details' | 'postpone' | null>(null);
  const done = isStepDone(step);
  const state = dueState(step, today);
  // Its colour says how far it is: full once done, filling while under way, plain before; what is late has its own.
  const progress = stepProgress(step);
  const tint = useTint(accent ?? 'blue');
  const look = done ? { bg: tint.fill, line: tint.fill } : state === 'overdue' ? { bg: c.warnSoft, line: c.warn } : progress > 0 ? { bg: tint.soft, line: tint.line } : { bg: c.surface, line: c.line };
  const meta = [
    step.due && !done ? whenLabel(step, today) : '',
    step.kind === 'slider' && step.stops ? step.stops[Math.min(step.stop ?? 0, step.stops.length - 1)] : '',
    !done && progress > 0 ? tplan.underWay(Math.round(progress * 100)) : '',
    (step.postponed ?? 0) >= POSTPONED_SHOWN ? tg.postponed(step.postponed!) : '',
  ].filter(Boolean);

  return (
    <View testID="goal-step" style={{ borderRadius: 16, borderWidth: 1, borderColor: look.line, backgroundColor: look.bg, overflow: 'hidden', padding: space.sm, gap: space.sm }}>
      {!done && state !== 'overdue' ? <Fill value={progress} color={tint.fill} /> : null}
      <Row style={{ gap: space.sm, alignItems: 'flex-start' }}>
        {step.kind === 'check' && <CheckBox step={step} accent={accent} onPatch={(p) => useGoals.getState().editStep(step.id, p)} />}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={tg.details(step.title)}
          onPress={() => setSheet('details')}
          style={{ flex: 1, minHeight: size.icon, justifyContent: 'center', gap: 2, paddingLeft: step.kind === 'check' ? 0 : space.xs }}>
          <Row style={{ gap: 6, alignItems: 'baseline' }}>
            {n ? <Mono style={{ fontSize: 12, color: c.ink2 }}>{n}</Mono> : null}
            <Body style={[{ flexShrink: 1 }, done && { color: c.ink2, textDecorationLine: 'line-through' }]}>{step.title}</Body>
            <PriorityMark priority={step.priority} />
          </Row>
          {meta.length > 0 && (
            <Mono style={{ fontSize: 12, color: state === 'overdue' && !done ? c.warn : c.ink2 }}>
              {step.remind && step.due && !done ? '◷ ' : ''}
              {meta.join(' · ')}
            </Mono>
          )}
          {step.note ? (
            <Mono numberOfLines={1} style={{ fontSize: 12, color: c.ink2 }}>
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

/** −  4,5 / 10 km  + : tap to step, or tap the number to type it. */
function NumberInput({ step, accent, readOnly, onPatch }: Act) {
  const target = step.target ?? 0;
  return (
    <View style={{ gap: space.xs, paddingLeft: space.xs }}>
      <StepperField
        lazy
        name={tg.valueOf(step.title)}
        less={tst.less(step.title)}
        more={tst.more(step.title)}
        value={step.value ?? 0}
        onChange={(value) => onPatch({ value })}
        inc={amountInc(target, step.unit)}
        suffix={`/ ${num(target)}${step.unit ? ` ${unitFor(target, step.unit)}` : ''}`}
        readOnly={readOnly}
      />
      <ContribBar step={step} accent={accent} />
    </View>
  );
}
