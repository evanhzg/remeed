import { type ComponentRef, useEffect, useRef, useState } from 'react';
import { Platform, Pressable, TextInput, View } from 'react-native';
import { Segments } from '@/components/GoalsBits';
import { Body, Button, Field, FieldLabel, Icon, inputLook, Muted, Row, usePalette } from '@/components/ui';
import { font, radius, size, space } from '@/constants/theme';
import { ChapterField } from '@/components/GoalsSheets';
import { tg, tgs, tgt } from '@/lib/i18n';
import { parseDuration } from '@/lib/timers';
import { cleanChapter, kindDefaults, MAX_BULK_STEPS, MAX_STOPS, MIN_STOPS, parseAmount, parseStepLines, parseStops, type StepKind, STEP_KINDS } from '@/lib/goals';
import { useGoals } from '@/lib/goalsStore';

/** "Ajouter des étapes": folded away until tapped; one step per line, all of the chosen kind. */
export function AddSteps({ goalId, autoOpen, chapters = [] }: { goalId: string; autoOpen: boolean; chapters?: string[] }) {
  const c = usePalette();
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const [open, setOpen] = useState(autoOpen);
  const [focused, setFocused] = useState(false);
  const [text, setText] = useState('');
  const [kind, setKind] = useState<StepKind>('check');
  const [stops, setStops] = useState(tg.defaultStops.join('\n'));
  const [target, setTarget] = useState('');
  const [unit, setUnit] = useState('');
  const [chapter, setChapter] = useState('');
  const [duration, setDuration] = useState('5');
  const parsedDuration = parseDuration(duration);
  const titles = parseStepLines(text);
  const parsedStops = parseStops(stops);
  const parsedTarget = parseAmount(target);
  const needsTarget = kind === 'counter' || kind === 'number';
  const ok = titles.length > 0 && (kind !== 'slider' || !!parsedStops) && (!needsTarget || (parsedTarget !== undefined && parsedTarget > 0)) && (kind !== 'timer' || parsedDuration !== undefined);
  const tooMany = text.split('\n').filter((l) => l.trim()).length > MAX_BULK_STEPS;

  // Opening it (by hand or for a new goal) puts the cursor in the text area.
  useEffect(() => {
    if (open) input.current?.focus();
  }, [open]);

  const submit = () => {
    if (!ok) return;
    const fields = kindDefaults(kind, parsedStops ?? tg.defaultStops);
    for (const title of titles) {
      useGoals.getState().addStep(goalId, {
        ...fields,
        title,
        kind,
        chapter: cleanChapter(chapter),
        ...(kind === 'timer' ? { durationSec: parsedDuration } : {}),
        ...(kind === 'counter' ? { target: Math.max(1, Math.round(parsedTarget!)) } : {}),
        ...(kind === 'number' ? { target: parsedTarget, unit: unit.trim() || undefined } : {}),
      });
    }
    setText('');
    input.current?.focus();
  };

  return (
    <View style={{ gap: space.md }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={tgs.panel}
        accessibilityState={{ expanded: open }}
        aria-expanded={open}
        onPress={() => setOpen(!open)}
        style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: size.tap }}>
        <Icon name={open ? 'chevron-down' : 'chevron-forward'} size={18} color={c.muted} />
        <Body>{tgs.panel}</Body>
      </Pressable>
      {open && (
        <View style={{ gap: space.md }}>
          <View style={{ gap: 6 }}>
            <FieldLabel>{tgs.lines}</FieldLabel>
            {/* Enter is a new line; only the button adds. */}
            <TextInput
              ref={input}
              value={text}
              onChangeText={setText}
              multiline
              onFocus={() => setFocused(true)}
              onBlur={() => setFocused(false)}
              accessibilityLabel={tgs.lines}
              placeholder={tg.addStepPlaceholder}
              placeholderTextColor={c.muted}
              style={[
                { minHeight: 132, borderWidth: 1, borderRadius: radius.md, padding: space.md, fontFamily: font.text, fontSize: 17, textAlignVertical: 'top' },
                inputLook(c, focused),
                Platform.OS === 'web' && ({ outlineStyle: 'none' } as object),
              ]}
            />
            {tooMany && <Muted style={{ fontSize: 13, color: c.warn }}>{tgs.max(MAX_BULK_STEPS)}</Muted>}
          </View>
          <Segments options={STEP_KINDS.map((k) => ({ key: k, label: tg.kinds[k] }))} value={kind} onChange={setKind} />
          {kind === 'slider' && (
            <View style={{ gap: 6 }}>
              <Row>
                <Field label={tg.stops} value={stops} onChangeText={setStops} multiline style={{ minHeight: 112, paddingTop: space.md, textAlignVertical: 'top' }} />
              </Row>
              <Muted style={{ fontSize: 13, color: parsedStops ? c.muted : c.warn }}>{tg.stopsHint(MIN_STOPS, MAX_STOPS)}</Muted>
            </View>
          )}
          {kind === 'timer' && (
            <View style={{ gap: 6 }}>
              <Row>
                <Field label={tgt.duration} value={duration} onChangeText={setDuration} placeholder="5" />
              </Row>
              <Muted style={{ fontSize: 13, color: parsedDuration ? c.muted : c.warn }}>{tgt.durationHint}</Muted>
            </View>
          )}
          {needsTarget && (
            <Row style={{ alignItems: 'flex-end' }}>
              <Field label={tg.target} value={target} onChangeText={setTarget} keyboardType="decimal-pad" inputMode="decimal" placeholder={kind === 'counter' ? '5' : '10'} style={{ minWidth: 0 }} />
              {kind === 'number' && <Field label={tg.unit} value={unit} onChangeText={setUnit} placeholder="km" />}
            </Row>
          )}
          <ChapterField value={chapter} onChange={setChapter} existing={chapters} />
          <Button icon="add" label={tgs.add(titles.length)} disabled={!ok} onPress={submit} />
        </View>
      )}
    </View>
  );
}
