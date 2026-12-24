import { type ComponentRef, type ReactNode, type RefObject, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Animated, Platform, Pressable, Text, View } from 'react-native';
import { GummyIcon, useReducedMotion } from '@/components/Gummy';
import { Icon, type IconName, usePalette } from '@/components/ui';
import { font, radius, size, space } from '@/constants/theme';
import { EDGE, followed, HOLD_MS, openedBy, wayOf } from '@/lib/swipe';

export type PageTab<K extends string> = { key: K; label: string; icon?: IconName; /** How many things wait there. */ badge?: number; /** What it holds, under its name (even when that is nothing: '—'). */ note?: string };
/** How far a finger has pulled the page: -1 the part before, 1 the next; null = let go. */
type Pull = RefObject<((f: number | null) => void) | null>;

/** The edge that leads is quick, the other one trails: the highlight stretches on its way. */
const LEAD = { stiffness: 380, damping: 27, mass: 1, useNativeDriver: false } as const;
const TRAIL = { stiffness: 190, damping: 21, mass: 1, useNativeDriver: false } as const;

/** The parts of a page, one shown at a time. With icons, they stand over the words. */
export function PageTabs<K extends string>({ tabs, value, onChange, pull }: { tabs: PageTab<K>[]; value: K; onChange: (key: K) => void; pull?: Pull }) {
  const c = usePalette();
  const reduced = useReducedMotion();
  const n = tabs.length;
  const at = Math.max(0, tabs.findIndex((t) => t.key === value));
  // Both ends of the highlight, counted in tabs.
  const left = useRef(new Animated.Value(at)).current;
  const right = useRef(new Animated.Value(at + 1)).current;
  const was = useRef(at);
  const [taps, setTaps] = useState<Partial<Record<K, number>>>({});

  const settle = (from: number) => {
    if (reduced) {
      left.setValue(at);
      right.setValue(at + 1);
      return;
    }
    const forth = at >= from;
    Animated.parallel([
      Animated.spring(left, { toValue: at, ...(forth ? TRAIL : LEAD) }),
      Animated.spring(right, { toValue: at + 1, ...(forth ? LEAD : TRAIL) }),
    ]).start();
  };
  useEffect(() => {
    settle(was.current);
    was.current = at;
  }, [at, n]);
  useEffect(() => {
    if (!pull) return;
    pull.current = (f) => {
      if (f === null) return settle(at);
      left.setValue(at + (f < 0 ? f : f * 0.35));
      right.setValue(at + 1 + (f > 0 ? f : f * 0.35));
    };
    return () => {
      pull.current = null;
    };
  });

  const tall = tabs.some((t) => t.icon);
  const noted = tabs.some((t) => t.note);
  const part = (v: Animated.Value, back?: boolean) => v.interpolate({ inputRange: [0, n], outputRange: back ? ['100%', '0%'] : ['0%', '100%'] });
  return (
    <View style={{ padding: 4, borderRadius: tall ? 22 : radius.pill, backgroundColor: c.bgMuted, overflow: 'hidden' }}>
      <View style={{ flexDirection: 'row' }}>
        <Animated.View
          testID="page-pill"
          aria-hidden
          pointerEvents="none"
          style={{ position: 'absolute', top: 0, bottom: 0, left: part(left), right: part(right, true), borderRadius: tall ? 18 : radius.pill, backgroundColor: c.surface, boxShadow: c.shadowCard }}
        />
        {tabs.map(({ key, label, icon, badge, note }) => {
          const on = key === value;
          const color = on ? c.accentText : c.muted;
          return (
            <Pressable
              key={key}
              accessibilityRole="button"
              accessibilityLabel={note && note !== '—' ? `${label}, ${note}` : label}
              aria-pressed={on}
              onPress={() => {
                setTaps((t) => ({ ...t, [key]: (t[key] ?? 0) + 1 }));
                onChange(key);
              }}
              style={{ flex: 1, minWidth: 0, minHeight: noted ? 76 : tall ? 58 : size.tap - 4, gap: 3, alignItems: 'center', justifyContent: 'center' }}>
              {icon ? (
                <View>
                  <GummyIcon on={on} tap={taps[key] ?? 0}>
                    <Icon name={on ? (icon.replace(/-outline$/, '') as IconName) : icon} size={21} color={color} />
                  </GummyIcon>
                  {badge ? (
                    <View aria-hidden style={{ position: 'absolute', left: 14, top: -5, minWidth: 16, height: 16, paddingHorizontal: 4, borderRadius: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: c.warn }}>
                      <Text style={{ fontFamily: font.monoMedium, fontSize: 10, color: c.surface }}>{badge > 9 ? '9+' : badge}</Text>
                    </View>
                  ) : null}
                </View>
              ) : null}
              <Text numberOfLines={1} style={{ fontFamily: on ? font.textMedium : font.text, fontSize: tall ? 12.5 : 16, color: on ? c.ink : c.muted }}>{label}</Text>
              {note ? <Text numberOfLines={1} style={{ fontFamily: font.monoMedium, fontSize: 12, lineHeight: 15, color: note === '—' ? c.muted : c.accentText }}>{note}</Text> : null}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const AWAY_MS = 120;
const IN_MS = 420;
const EACH_MS = 34;

/** The nearest thing that scrolls up and down, whether or not it is full. */
const scrollerOf = (el: HTMLElement): HTMLElement => {
  for (let x = el.parentElement; x; x = x.parentElement) if (/auto|scroll/.test(getComputedStyle(x).overflowY)) return x;
  return el;
};
/** Under the finger, something that moves sideways by itself: a line of choices, the month, a slider, a text being written. */
function ownsSide(target: EventTarget | null, until: HTMLElement): boolean {
  for (let x = target instanceof Element ? target : null; x && x !== until; x = x.parentElement) {
    if (x.matches('[data-testid="calendar-month"], input[type="range"], input:focus, textarea:focus, [data-swipe="own"]')) return true;
    if (x.scrollWidth > x.clientWidth + 1 && /auto|scroll/.test(getComputedStyle(x).overflowX)) return true;
  }
  return false;
}

/**
 * The tabs and the part they show. On the web a swipe goes to the part beside: the page and the highlight follow
 * the finger, then what the new part is made of comes from that side, one thing after the other.
 */
export function TabPages<K extends string>({ tabs, value, onChange, children }: { tabs: PageTab<K>[]; value: K; onChange: (key: K) => void; children: ReactNode }) {
  const reduced = useReducedMotion();
  const page = useRef<ComponentRef<typeof View>>(null);
  const pull: Pull = useRef(null);
  const at = Math.max(0, tabs.findIndex((t) => t.key === value));
  const was = useRef(at);
  const now = useRef({ at, tabs, onChange });
  now.current = { at, tabs, onChange };

  useLayoutEffect(() => {
    const from = was.current;
    was.current = at;
    const el = page.current as unknown as HTMLElement | null;
    if (Platform.OS !== 'web' || !el || from === at) return;
    rest(el);
    // Read from its top, and not from as far down as the part before was.
    const box = scrollerOf(el);
    const top = el.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop - 96;
    if (box.scrollTop > top) box.scrollTop = Math.max(0, top);
    if (!reduced) comeIn(el, at > from ? 1 : -1);
  }, [at]);

  useEffect(() => {
    const el = page.current as unknown as HTMLElement | null;
    if (Platform.OS !== 'web' || !el) return;
    const box = scrollerOf(el);
    let start: { x: number; y: number; t: number; side: boolean } | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const back = () => {
      el.style.transition = 'transform 260ms cubic-bezier(0.34, 1.4, 0.64, 1), opacity 160ms';
      el.style.transform = 'translateX(0px)';
      el.style.opacity = '1';
      pull.current?.(null);
      clearTimeout(timer);
      timer = setTimeout(() => rest(el), 280);
    };
    const down = (e: TouchEvent) => {
      const p = e.touches[0];
      const away = p.clientX < EDGE || p.clientX > window.innerWidth - EDGE;
      if (e.touches.length > 1) {
        if (start?.side) back();
        start = null;
        return;
      }
      start = away || ownsSide(e.target, box) ? null : { x: p.clientX, y: p.clientY, t: e.timeStamp, side: false };
    };
    const move = (e: TouchEvent) => {
      if (!start) return;
      const p = e.touches[0];
      const dx = p.clientX - start.x;
      if (!start.side) {
        const way = wayOf(dx, p.clientY - start.y);
        if (!way) return;
        if (way === 'other' || e.timeStamp - start.t > HOLD_MS) {
          start = null;
          return;
        }
        start.side = true;
        clearTimeout(timer);
        el.style.transition = 'none';
      }
      if (reduced) return;
      const { at: i, tabs: all } = now.current;
      const x = followed(dx, i, all.length);
      const f = Math.max(-1, Math.min(1, -x / (el.offsetWidth * 0.75)));
      el.style.transform = `translateX(${x.toFixed(1)}px)`;
      el.style.opacity = String(1 - Math.abs(f) * 0.6);
      pull.current?.(f);
    };
    const up = (e: TouchEvent) => {
      const s = start;
      start = null;
      if (!s?.side) return;
      const { at: i, tabs: all, onChange: go } = now.current;
      const dx = e.changedTouches[0].clientX - s.x;
      const to = e.type === 'touchcancel' ? i : openedBy(dx, e.timeStamp - s.t, el.offsetWidth, i, all.length);
      if (to === i) return back();
      if (reduced) return go(all[to].key);
      el.style.transition = `transform ${AWAY_MS}ms ease-in, opacity ${AWAY_MS}ms`;
      el.style.transform = `translateX(${dx < 0 ? '-' : ''}60%)`;
      el.style.opacity = '0';
      setTimeout(() => go(all[to].key), AWAY_MS);
      // Should the part not change after all.
      timer = setTimeout(() => rest(el), AWAY_MS + 600);
    };
    // Up and down stays with the browser, sideways is ours.
    const touch = box.style.touchAction;
    box.style.touchAction = 'pan-y pinch-zoom';
    const opts = { passive: true } as const;
    box.addEventListener('touchstart', down, opts);
    box.addEventListener('touchmove', move, opts);
    box.addEventListener('touchend', up, opts);
    box.addEventListener('touchcancel', up, opts);
    return () => {
      clearTimeout(timer);
      box.style.touchAction = touch;
      box.removeEventListener('touchstart', down);
      box.removeEventListener('touchmove', move);
      box.removeEventListener('touchend', up);
      box.removeEventListener('touchcancel', up);
    };
  }, [reduced]);

  return (
    <>
      <PageTabs tabs={tabs} value={value} onChange={onChange} pull={pull} />
      <View ref={page} testID="tab-page" style={{ gap: space.lg }}>{children}</View>
    </>
  );
}

function rest(el: HTMLElement) {
  for (const p of ['transition', 'transform', 'opacity']) el.style.removeProperty(p);
}

/** What the part is made of, from the side it is on. */
function comeIn(el: HTMLElement, way: 1 | -1) {
  const blocks = [...(el.children.length === 1 ? el.children[0].children : el.children)];
  blocks
    .filter((b): b is HTMLElement => b instanceof HTMLElement && b.offsetHeight > 0 && b.getBoundingClientRect().top < window.innerHeight)
    .forEach((b, i) =>
      b.animate?.(
        [
          { opacity: 0, transform: `translateX(${way * 56}px) scale(0.96)` },
          { opacity: 1, offset: 0.45 },
          { opacity: 1, transform: 'none' },
        ],
        { duration: IN_MS, delay: i * EACH_MS, easing: 'cubic-bezier(0.34, 1.35, 0.64, 1)', fill: 'backwards' },
      ),
    );
}
