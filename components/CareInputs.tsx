import { Pressable, View } from 'react-native';
import { MoodFace } from '@/components/MoodFace';
import { StepperField } from '@/components/StepperField';
import { Body, H2, IconButton, Mono, Muted, pressedState, Row, usePalette } from '@/components/ui';
import { font, radius, space } from '@/constants/theme';
import { type Custom, defOf, pairOk } from '@/lib/care';
import { measureAsk, measureEnds, measureName, tca } from '@/lib/careText';

/** Five faces; tapping the chosen one again takes it back. */
export function Faces({ value, onChange }: { value: number | undefined; onChange: (v: number | undefined) => void }) {
  const c = usePalette();
  return (
    <View style={{ flexDirection: 'row' }}>
      {tca.moods.map((label, i) => {
        const on = value === i + 1;
        return (
          <Pressable
            key={label}
            accessibilityRole="button"
            accessibilityLabel={label}
            {...pressedState(on)}
            onPress={() => onChange(on ? undefined : i + 1)}
            style={({ pressed }) => ({ flex: 1, alignItems: 'center', gap: 6, paddingVertical: space.xs, transform: [{ scale: pressed ? 0.92 : 1 }] })}>
            <MoodFace level={i + 1} size={46} on={on} />
            <Body numberOfLines={1} style={{ fontSize: 13, lineHeight: 16, fontFamily: on ? font.textSemi : font.text, color: on ? c.accentText : c.ink2 }}>{label}</Body>
          </Pressable>
        );
      })}
    </View>
  );
}

/** 0 to 10 on one line: a tap picks, a second tap on the same one takes it back. */
export function Level({ name, value, onChange, low, high }: { name: string; value: number | undefined; onChange: (v: number | undefined) => void; low?: string; high?: string }) {
  const c = usePalette();
  return (
    <View style={{ gap: 4 }}>
      <View role="group" aria-label={name} style={{ flexDirection: 'row', gap: 2 }}>
        {Array.from({ length: 11 }, (_, v) => {
          const on = value === v;
          const under = value !== undefined && v <= value;
          return (
            <Pressable
              key={v}
              accessibilityRole="button"
              accessibilityLabel={`${name} ${tca.outOf(String(v), 10)}`}
              {...pressedState(on)}
              onPress={() => onChange(on ? undefined : v)}
              style={({ pressed }) => ({
                flex: 1,
                minHeight: 48,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: on ? c.accent : under || pressed ? c.accentSoft : c.bgMuted,
                borderTopLeftRadius: v === 0 ? radius.md : 4,
                borderBottomLeftRadius: v === 0 ? radius.md : 4,
                borderTopRightRadius: v === 10 ? radius.md : 4,
                borderBottomRightRadius: v === 10 ? radius.md : 4,
              })}>
              <Mono style={{ fontSize: 14, color: on ? c.onAccent : under ? c.accentText : c.ink2 }}>{v}</Mono>
            </Pressable>
          );
        })}
      </View>
      {low || high ? (
        <Row style={{ justifyContent: 'space-between' }}>
          <Muted style={{ fontSize: 13 }}>{low}</Muted>
          <Muted style={{ fontSize: 13 }}>{high}</Muted>
        </Row>
      ) : null}
    </View>
  );
}

/** One measure of the check-in, asked the way it is answered. `last`: what it was, where + and − start from. */
export function MeasureField({ id, custom, values, last, onChange }: { id: string; custom: Custom[]; values: Record<string, number>; last: Record<string, number>; onChange: (key: string, v: number | undefined) => void }) {
  const c = usePalette();
  const def = defOf(id, custom);
  if (!def) return null;
  const name = measureName(id, custom);
  const stepper = (key: string, label: string | undefined, start: number) => (
    <StepperField
      key={key}
      label={label}
      name={label ?? name}
      value={values[key]}
      onChange={(v) => onChange(key, v)}
      inc={def.step}
      min={def.min}
      max={def.max}
      unit={def.unit}
      empty={last[key] ?? start}
    />
  );
  const set = id === 'bp' ? values.sys !== undefined || values.dia !== undefined : values[id] !== undefined;
  return (
    <View testID={`measure-${id}`} style={{ gap: space.sm }}>
      <Row style={{ minHeight: 44, justifyContent: 'space-between' }}>
        <H2 style={{ fontSize: 18, flex: 1 }}>{measureAsk(id, custom)}</H2>
        {set && (def.kind === 'number' || def.kind === 'pair') ? (
          <IconButton icon="close" tone="ghost" label={tca.clear(name)} onPress={() => (id === 'bp' ? ['sys', 'dia'] : [id]).forEach((k) => onChange(k, undefined))} />
        ) : null}
      </Row>
      {def.kind === 'faces' ? (
        <Faces value={values[id]} onChange={(v) => onChange(id, v)} />
      ) : def.kind === 'level' ? (
        <Level name={name} value={values[id]} onChange={(v) => onChange(id, v)} {...measureEnds(id)} />
      ) : def.kind === 'pair' ? (
        <>
          <Row style={{ flexWrap: 'wrap', gap: space.md }}>
            {stepper('sys', tca.sys, 120)}
            {stepper('dia', tca.dia, 80)}
          </Row>
          {pairOk(values) ? null : <Muted style={{ color: c.danger }}>{tca.pairWrong}</Muted>}
        </>
      ) : (
        stepper(id, undefined, def.start)
      )}
    </View>
  );
}
