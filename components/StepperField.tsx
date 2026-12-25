import { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, TextInput, View } from 'react-native';
import { FieldLabel, Icon, Mono, usePalette } from '@/components/ui';
import { font, radius, size, space } from '@/constants/theme';
import { commaDecimal, num, tst } from '@/lib/i18n';
import { parseAmount } from '@/lib/goals';
import { stepTo } from '@/lib/steps';

type Props = {
  /** Shown above the field, and read by screen readers; `name` replaces it for them only. */
  label?: string;
  name: string;
  value: number | undefined;
  onChange: (value: number) => void;
  /** What one tap adds or removes; may depend on the value. */
  inc?: number | ((v: number) => number);
  min?: number;
  max?: number;
  unit?: string;
  /** Beside the value, such as "/ 10 km". */
  suffix?: string;
  format?: (v: number) => string;
  parse?: (text: string) => number | undefined;
  /** Where + starts from when there is no value yet. */
  empty?: number;
  /** Writes only on Enter, on leaving the field, or when a held button is released: for values saved at once. */
  lazy?: boolean;
  readOnly?: boolean;
  less?: string;
  more?: string;
  big?: boolean;
};

/**
 * −  12  + : tap to step, hold to go fast, or tap the number to type it.
 * Used wherever a number is asked for in lists, goals and workouts.
 */
const typedAmount = (text: string) => parseAmount(text, commaDecimal);

export function StepperField({ label, name, value, onChange, inc = 1, min = 0, max = 1e6, unit, suffix, format = num, parse = typedAmount, empty = 0, lazy, readOnly, less, more, big }: Props) {
  const c = usePalette();
  const [typing, setTyping] = useState(false);
  const [text, setText] = useState('');
  // While a button is held, the value runs ahead of the saved one.
  const [held, setHeld] = useState<number | undefined>(undefined);
  const now = useRef<number | undefined>(undefined);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const shown = held ?? value;
  useEffect(() => () => clearTimeout(timer.current), []);

  const step = (dir: -1 | 1) => stepTo(now.current ?? value ?? empty, dir, inc, min, max);
  const press = (dir: -1 | 1) => {
    now.current = undefined;
    onChange(step(dir));
  };
  const hold = (dir: -1 | 1) => {
    let wait = 160;
    const go = () => {
      now.current = step(dir);
      setHeld(now.current);
      wait = Math.max(45, wait * 0.92);
      timer.current = setTimeout(go, wait);
    };
    go();
  };
  const release = () => {
    clearTimeout(timer.current);
    if (now.current !== undefined) onChange(now.current);
    now.current = undefined;
    setHeld(undefined);
  };
  const typed = (t: string) => {
    const n = parse(t);
    return n === undefined ? undefined : Math.min(max, Math.max(min, n));
  };
  const commit = () => {
    const n = typed(text);
    if (n !== undefined && n !== value) onChange(n);
  };

  const px = big ? 56 : size.icon;
  const side = (dir: -1 | 1) => {
    const off = readOnly || (dir < 0 ? (shown ?? empty) <= min : (shown ?? empty) >= max);
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={dir < 0 ? (less ?? tst.less(name)) : (more ?? tst.more(name))}
        disabled={off && held === undefined}
        onPress={() => press(dir)}
        onLongPress={() => hold(dir)}
        onPressOut={release}
        delayLongPress={350}
        style={({ pressed }) => [
          { width: px, height: px, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: pressed ? c.line : c.surface, opacity: off ? 0.5 : 1 },
          Platform.OS === 'web' && ({ userSelect: 'none', WebkitTouchCallout: 'none', touchAction: 'manipulation' } as object),
        ]}>
        <Icon name={dir < 0 ? 'remove' : 'add'} size={big ? 26 : 20} color={c.ink} />
      </Pressable>
    );
  };

  const face = typing ? text : shown === undefined ? '' : format(shown);
  return (
    <View style={{ gap: 6, alignItems: 'flex-start' }}>
      {label ? <FieldLabel>{label}</FieldLabel> : null}
      <View style={{ flexDirection: 'row', alignItems: 'center', borderRadius: radius.pill, padding: 2, gap: 2, backgroundColor: c.bgMuted, borderWidth: 1, borderColor: typing ? c.accent : c.bgMuted }}>
        {side(-1)}
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, minWidth: big ? 96 : 64, paddingHorizontal: space.xs }}>
          <TextInput
            value={face}
            onChangeText={(t) => {
              setText(t);
              const n = lazy ? undefined : typed(t);
              if (n !== undefined) onChange(n);
            }}
            editable={!readOnly}
            onFocus={() => {
              setText(shown === undefined ? '' : format(shown));
              setTyping(true);
            }}
            onBlur={() => {
              setTyping(false);
              commit();
            }}
            onSubmitEditing={commit}
            accessibilityLabel={name}
            placeholder="–"
            placeholderTextColor={c.muted}
            keyboardType="decimal-pad"
            inputMode="decimal"
            enterKeyHint="done"
            selectTextOnFocus
            style={[
              { width: Math.max(2, face.length) * (big ? 17 : 10.5) + 8, minHeight: px, padding: 0, textAlign: 'center', fontFamily: font.monoMedium, fontSize: big ? 26 : 17, color: c.ink, backgroundColor: 'transparent' },
              Platform.OS === 'web' && ({ outlineStyle: 'none' } as object),
            ]}
          />
          {unit || suffix ? <Mono style={{ color: c.muted, fontSize: big ? 16 : 14 }}>{suffix ?? unit}</Mono> : null}
        </View>
        {side(1)}
      </View>
    </View>
  );
}
