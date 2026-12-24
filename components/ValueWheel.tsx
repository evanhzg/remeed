import { type ComponentRef, memo, type RefObject, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { type NativeScrollEvent, type NativeSyntheticEvent, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { Eyebrow, IconButton, Muted, Row, usePalette } from '@/components/ui';
import { useTint } from '@/components/Tinted';
import { font, space } from '@/constants/theme';
import type { Accent } from '@/lib/goals';
import { num } from '@/lib/i18n';
import { tlog } from '@/lib/logText';
import { lastLine, lineOf, nudge, textAt, type Wheel } from '@/lib/wheel';

const web = Platform.OS === 'web';
const NUMBER = 96;
const RULER = 62;
/** Without a finger on it nor a move for so long, it has stopped. */
const STILL_MS = 110;

/**
 * A number on a ruler: slid under its needle, or typed where it is written. Both say the same text, and what is
 * typed stays as typed. Nothing is entered until it is touched.
 */
export function ValueWheel({ label, unit, name, value, onChange, wheel, accent, color, note, autoFocus, onSubmit }: {
  /** Names the field. */
  label: string;
  unit: string;
  /** Over it, and in its buttons. */
  name: string;
  value: string;
  onChange: (text: string) => void;
  wheel: Wheel;
  accent: Accent;
  /** Of the number: what it means, if anything. */
  color?: string;
  /** What it means, in words. */
  note?: string;
  autoFocus?: boolean;
  onSubmit?: () => void;
}) {
  const c = usePalette();
  const tint = useTint(accent);
  const scroller = useRef<ComponentRef<typeof ScrollView>>(null);
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const [width, setWidth] = useState(0);
  const [focused, setFocused] = useState(false);
  /** Under a finger, or still going from it: only then does the ruler say the value. */
  const moving = useRef(false);
  const smooth = useRef(false);
  const line = lineOf(wheel, value);
  const now = useRef({ value, line, onChange, wheel });
  now.current = { value, line, onChange, wheel };

  useLayoutEffect(() => {
    if (!width || moving.current) return;
    scroller.current?.scrollTo({ x: line * wheel.gap, animated: smooth.current });
    smooth.current = false;
  }, [width, line, wheel.gap]);

  const slid = (x: number) => {
    const { wheel: w, line: was } = now.current;
    const at = Math.max(0, Math.min(lastLine(w), Math.round(x / w.gap)));
    // On the same line, what was typed stays as it was.
    if (moving.current && at !== was) now.current.onChange(num(textAt(w, at)));
  };
  useWebScroll(scroller, moving, () => now.current.wheel.gap);

  const step = (way: 1 | -1) => {
    moving.current = false;
    smooth.current = true;
    onChange(num(nudge(wheel, value, way)));
  };
  const goTo = (x: number) => {
    const at = Math.max(0, Math.min(lastLine(wheel), Math.round((x - width / 2) / wheel.gap)));
    moving.current = false;
    smooth.current = true;
    onChange(num(textAt(wheel, at)));
  };
  const empty = !value.trim();

  return (
    <View testID="wheel" style={{ borderRadius: 24, borderWidth: 1, borderColor: focused ? tint.fg : tint.line, backgroundColor: tint.soft, overflow: 'hidden' }}>
      <Row style={{ minHeight: 44, paddingLeft: space.lg, paddingRight: space.xs, justifyContent: 'space-between' }}>
        <Eyebrow>{name}</Eyebrow>
        {empty ? null : (
          <Pressable accessibilityRole="button" accessibilityLabel={tlog.clear(name)} onPress={() => { moving.current = false; onChange(''); }} style={{ minHeight: 44, paddingHorizontal: space.md, justifyContent: 'center' }}>
            <Text style={{ fontFamily: font.textMedium, fontSize: 14, color: c.ink2 }}>{tlog.clearShort}</Text>
          </Pressable>
        )}
      </Row>
      <View onLayout={(e) => setWidth(Math.round(e.nativeEvent.layout.width))} style={{ height: NUMBER + RULER }}>
        <ScrollView
          ref={scroller}
          testID="wheel-ruler"
          horizontal
          aria-hidden
          focusable={false}
          keyboardShouldPersistTaps="always"
          nestedScrollEnabled
          showsHorizontalScrollIndicator={false}
          scrollEventThrottle={16}
          decelerationRate="normal"
          {...(web ? null : { snapToInterval: wheel.gap })}
          onScrollBeginDrag={() => {
            if (!web) moving.current = true;
          }}
          onMomentumScrollEnd={() => {
            if (!web) moving.current = false;
          }}
          onScroll={(e: NativeSyntheticEvent<NativeScrollEvent>) => slid(e.nativeEvent.contentOffset.x)}
          style={[{ flex: 1 }, web && ({ overscrollBehaviorX: 'contain', touchAction: 'pan-x', cursor: 'grab' } as object)]}>
          {width ? (
            <View style={{ width: width + lastLine(wheel) * wheel.gap }}>
              <Pressable focusable={false} onPress={() => input.current?.focus()} style={[{ height: NUMBER }, web && ({ cursor: 'text' } as object)]} />
              <Pressable testID="wheel-lines" focusable={false} onPress={(e) => goTo((e.nativeEvent as unknown as { offsetX?: number }).offsetX ?? e.nativeEvent.locationX)} style={{ height: RULER }}>
                <Lines wheel={wheel} from={width / 2} color={empty ? c.muted : c.ink2} />
              </Pressable>
            </View>
          ) : null}
        </ScrollView>
        {/* Written over the ruler; a finger that slides on it slides the ruler. */}
        <View pointerEvents="box-none" style={{ position: 'absolute', left: 0, right: 0, top: 0, height: NUMBER, alignItems: 'center' }}>
          <TextInput
            ref={input}
            {...(web ? ({ 'data-big': 'true', dataSet: { big: 'true' } } as object) : null)}
            value={value}
            onChangeText={(v) => {
              moving.current = false;
              onChange(v);
            }}
            accessibilityLabel={label}
            inputMode="decimal"
            placeholder="—"
            placeholderTextColor={c.muted}
            autoFocus={autoFocus}
            selectTextOnFocus
            enterKeyHint="done"
            onSubmitEditing={onSubmit}
            onKeyPress={(e) => {
              const way = { ArrowUp: 1, ArrowDown: -1 }[e.nativeEvent.key] as 1 | -1 | undefined;
              if (!way) return;
              e.preventDefault();
              step(way);
            }}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            pointerEvents={focused ? 'auto' : 'none'}
            style={[{ width: Math.max(3, value.length + 1) * 33, maxWidth: '70%', height: 66, padding: 0, textAlign: 'center', fontFamily: font.monoMedium, fontSize: 52, color: color ?? c.ink, borderBottomWidth: 2, borderBottomColor: focused ? tint.fg : 'transparent' }, web && ({ outlineStyle: 'none' } as object)]}
          />
          <Muted pointerEvents="none" style={{ fontSize: 14, lineHeight: 24, color: c.ink2 }}>
            {unit}
            {note ? <Text style={{ fontFamily: font.textMedium, color: color ?? c.ink2 }}>{` · ${note}`}</Text> : null}
          </Muted>
        </View>
        <View pointerEvents="box-none" style={{ position: 'absolute', left: space.md, right: space.md, top: 10, flexDirection: 'row', justifyContent: 'space-between' }}>
          <IconButton icon="remove" label={tlog.less(name)} onPress={() => step(-1)} />
          <IconButton icon="add" label={tlog.more(name)} onPress={() => step(1)} />
        </View>
        <View aria-hidden pointerEvents="none" style={{ position: 'absolute', left: '50%', marginLeft: -2, top: NUMBER, width: 4, height: 28, borderRadius: 2, backgroundColor: tint.fg, opacity: empty ? 0.45 : 1 }} />
      </View>
    </View>
  );
}

/** The lines and their numbers: drawn once, however fast it goes by. */
const Lines = memo(function Lines({ wheel: w, from, color }: { wheel: Wheel; from: number; color: string }) {
  const part = w.every * w.gap;
  const last = lastLine(w);
  return (
    <View pointerEvents="none" style={{ flex: 1 }}>
      {Array.from({ length: Math.floor(last / w.every) + 1 }, (_, k) => {
        const lines = Math.min(w.every, last - k * w.every + 1);
        const d = Array.from({ length: lines }, (_, i) => `M${i * w.gap + 1} 0v${i === 0 ? 26 : w.every % 2 === 0 && i === w.every / 2 ? 19 : 13}`).join('');
        return (
          <View key={k} style={{ position: 'absolute', left: from + k * part - 1, top: 0 }}>
            <Svg width={part} height={26}>
              <Path d={d} stroke={color} strokeWidth={1.5} strokeLinecap="round" opacity={0.75} />
            </Svg>
            <Text style={{ width: 60, marginLeft: -29, marginTop: 4, textAlign: 'center', fontFamily: font.mono, fontSize: 12, color }}>{num(+(w.min + k * w.every * w.step).toFixed(1))}</Text>
          </View>
        );
      })}
    </View>
  );
});

/** On the web: knows when it is slid by a finger, a trackpad or a mouse that pulls it, and leaves it on a line. */
function useWebScroll(scroller: RefObject<ComponentRef<typeof ScrollView> | null>, moving: RefObject<boolean>, gap: () => number) {
  useEffect(() => {
    const el = scroller.current?.getScrollableNode?.() as HTMLElement | undefined;
    if (!web || !el?.addEventListener) return;
    let held = false;
    let mouse: { x: number; left: number; pulled: boolean } | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const settle = () => {
      if (held || !moving.current) return;
      const to = Math.round(el.scrollLeft / gap()) * gap();
      if (Math.abs(to - el.scrollLeft) < 1) moving.current = false;
      else scroller.current?.scrollTo({ x: to, animated: true }); // The element's own scrollTo is replaced by this one.
    };
    const soon = () => {
      clearTimeout(timer);
      timer = setTimeout(settle, STILL_MS);
    };
    const down = () => {
      held = true;
      moving.current = true;
    };
    const up = () => {
      held = false;
      soon();
    };
    const roll = (e: WheelEvent) => {
      if (Math.abs(e.deltaX) > Math.abs(e.deltaY) || e.shiftKey) moving.current = true;
      soon();
    };
    const grab = (e: PointerEvent) => {
      if (e.pointerType === 'mouse' && e.button === 0) mouse = { x: e.clientX, left: el.scrollLeft, pulled: false };
    };
    const pull = (e: PointerEvent) => {
      if (!mouse) return;
      const by = e.clientX - mouse.x;
      if (!mouse.pulled && Math.abs(by) < 4) return;
      mouse.pulled = true;
      down();
      el.scrollLeft = mouse.left - by;
    };
    const drop = () => {
      if (mouse?.pulled) {
        up();
        // The click that ends a pull is not a tap.
        const stop = (e: Event) => e.stopPropagation();
        window.addEventListener('click', stop, { capture: true, once: true });
        setTimeout(() => window.removeEventListener('click', stop, { capture: true }), 60);
      }
      mouse = null;
    };
    const quiet = { passive: true } as const;
    el.addEventListener('touchstart', down, quiet);
    el.addEventListener('touchend', up, quiet);
    el.addEventListener('touchcancel', up, quiet);
    el.addEventListener('wheel', roll, quiet);
    el.addEventListener('scroll', soon, quiet);
    el.addEventListener('pointerdown', grab);
    window.addEventListener('pointermove', pull);
    window.addEventListener('pointerup', drop);
    return () => {
      clearTimeout(timer);
      el.removeEventListener('touchstart', down);
      el.removeEventListener('touchend', up);
      el.removeEventListener('touchcancel', up);
      el.removeEventListener('wheel', roll);
      el.removeEventListener('scroll', soon);
      el.removeEventListener('pointerdown', grab);
      window.removeEventListener('pointermove', pull);
      window.removeEventListener('pointerup', drop);
    };
  }, []);
}
