import { useFocusEffect } from 'expo-router';
import { type ComponentRef, type ComponentType, type ReactNode, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useReducedMotion } from '@/components/Gummy';
import { goBack, ItemIcon, usePalette } from '@/components/ui';
import { stretchAt, stretchPath } from '@/lib/drop';
import { type DropFrom, InDrop, onLeave, resetDrop, useDrop } from '@/lib/dropStore';

const OPEN_MS = 600;
const CLOSE_MS = 460;
/** A page that never came: Today is given back. */
const LOST_MS = 5000;
/** A page that did not leave after all: it is given back. */
const STAYED_MS = 1500;
/** The icon on a bubble: its size, and its middle from the edge. */
const ICON = { size: 19, x: 15.5 };

/** Over Today: the bubble that was tapped, stretched until it covers it, and back. Nothing the rest of the time. */
export function StretchedBubble() {
  const at = useDrop((s) => s.at);
  const phase = useDrop((s) => s.phase);
  return at && phase !== 'open' ? <Stretched from={at} closing={phase === 'closing'} /> : null;
}

function Stretched({ from, closing }: { from: DropFrom; closing: boolean }) {
  const c = usePalette();
  const { width, height } = useWindowDimensions();
  const [t, setT] = useState(closing ? 1 : 0);
  /** Where the bubble is now, or null when it has gone meanwhile (the week, once seen). */
  const [home, setHome] = useState<number | null>(from.y);

  useLayoutEffect(() => {
    if (closing) {
      // Today is drawn again: the column may have changed while it was covered.
      const box = document.querySelector(`[data-testid="${from.bubble}"]`)?.getBoundingClientRect();
      setHome(box?.height ? box.top + box.height / 2 : null);
    }
    const ms = closing ? CLOSE_MS : OPEN_MS;
    let [frame, last, k] = [0, 0, 0];
    let stuck: ReturnType<typeof setTimeout> | undefined;
    const stop = () => {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
    };
    const end = () => {
      stop();
      setT(closing ? 0 : 1);
      if (!closing) return useDrop.setState({ phase: 'covered' });
      // The page takes a moment to leave: until it has (Panel), all stays as it is, or it would show again.
      useDrop.getState().go?.();
      stuck = setTimeout(resetDrop, STAYED_MS);
    };
    const step = (now: number) => {
      // A frame that took long (the page being made) holds it a moment, rather than having it jump.
      k += Math.min(34, last ? now - last : 16) / ms;
      last = now;
      if (k >= 1) return end();
      setT(closing ? 1 - k : k);
      frame = requestAnimationFrame(step);
    };
    // Even if the browser draws nothing (a hidden tab).
    const timer = setTimeout(end, ms * 3);
    frame = requestAnimationFrame(step);
    return () => {
      stop();
      clearTimeout(stuck);
    };
  }, [closing]);
  useEffect(() => {
    const lost = setTimeout(() => !useDrop.getState().taken && resetDrop(), LOST_MS);
    return () => clearTimeout(lost);
  }, []);

  const size = { w: width, h: height, at: home ?? from.y };
  const shape = stretchPath(t, size);
  const s = stretchAt(t, size);
  // The icon rides in the head, grows with it and fades.
  const ride = Math.min(1, t / 0.5);
  return (
    <View testID="stretched" aria-hidden style={[StyleSheet.absoluteFill, { zIndex: 20, overflow: 'hidden', opacity: home === null ? Math.min(1, t * 4) : 1 }]}>
      <Svg width={width} height={height} style={StyleSheet.absoluteFill}>
        <Path d={shape} fill={from.color} stroke={from.color === c.surface ? c.line : 'none'} />
        {/* It takes the page's colour as it spreads. */}
        <Path d={shape} fill={c.bg} fillOpacity={Math.max(0, Math.min(1, (t - 0.42) / 0.42))} />
      </Svg>
      {ride < 1 ? (
        <View style={{ position: 'absolute', left: s.tip - s.end + (ICON.x - 8) * (1 - ride) - ICON.size / 2, top: size.at - ICON.size / 2, opacity: 1 - ride ** 3, transform: [{ scale: 1 + 1.2 * ride }] }}>
          <ItemIcon name={from.icon} size={ICON.size} color={from.ink} />
        </View>
      ) : null}
    </View>
  );
}

/** A page that shows on its stretched bubble when it comes from one, and as usual from anywhere else. */
export function dropped<P extends object>(Page: ComponentType<P>) {
  return function Dropped(props: P) {
    // Only what was just tapped: mounted later or reloaded, it is a page like the others.
    const [on] = useState(() => !!useDrop.getState().at && !useDrop.getState().taken);
    return on ? <Panel><Page {...props} /></Panel> : <Page {...props} />;
  };
}

function Panel({ children }: { children: ReactNode }) {
  const reduced = useReducedMotion();
  const phase = useDrop((s) => s.phase);
  const ref = useRef<ComponentRef<typeof View>>(null);
  const shown = phase === 'covered' || phase === 'open';

  useLayoutEffect(() => {
    useDrop.setState({ taken: true });
    return resetDrop;
  }, []);
  useLayoutEffect(() => {
    if (phase !== 'covered') return;
    popCards(ref.current as unknown as HTMLElement);
    useDrop.setState({ phase: 'open' });
  }, [phase]);

  useFocusEffect(
    useCallback(() => {
      const off = onLeave((go) => {
        const now = useDrop.getState().phase;
        if (now === 'closing') return;
        // Without motion, or left before it was all there: at once.
        if (reduced || now !== 'open') return go();
        useDrop.setState({ phase: 'closing', go });
      });
      const key = (e: KeyboardEvent) => {
        // A sheet open on the page closes first.
        if (e.key === 'Escape' && !e.defaultPrevented && !document.querySelector('[aria-modal="true"]')) goBack('/');
      };
      document.addEventListener('keydown', key);
      return () => {
        off();
        document.removeEventListener('keydown', key);
      };
    }, [reduced]),
  );

  return (
    <InDrop.Provider value>
      <View ref={ref} testID="drop" pointerEvents={shown ? 'auto' : 'none'} style={[StyleSheet.absoluteFill, still, { opacity: shown ? 1 : 0 }, phase === 'closing' ? fade : null]}>
        {children}
      </View>
    </InDrop.Provider>
  );
}

/** Nothing scrolled here moves what is behind. */
const still = { overscrollBehavior: 'contain', touchAction: 'pan-y' } as object;
/** Always from fully there: with a transition, Safari can draw its end for a frame before it begins. */
const fade = { animationKeyframes: [{ from: { opacity: 1 }, to: { opacity: 0 } }], animationDuration: '110ms', animationFillMode: 'both', animationTimingFunction: 'linear' } as object;

const POP_MS = 460;
const EACH_MS = 60;
/** What the page is made of comes one after the other, from the top: its header, then each card. */
function popCards(root: HTMLElement | null) {
  const ground = root?.querySelector<HTMLElement>('[data-backdrop]');
  if (!root || !ground?.animate) return;
  ground.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 500 });
  const column = root.querySelector('[data-flow="page"]');
  const header = root.querySelector('[data-testid="screen-header"]');
  const all = column ? [header, ...column.children] : [...ground.parentElement!.children].filter((e) => e !== ground);
  // Further down nobody sees them come.
  const seen = all.filter((e): e is HTMLElement => e instanceof HTMLElement && e.offsetHeight > 0 && e.getBoundingClientRect().top < window.innerHeight);
  seen.forEach((e, i) =>
    e.animate(
      [
        { opacity: 0, transform: 'translateY(34px) scale(0.86)' },
        { opacity: 1, offset: 0.45 },
        { opacity: 1, transform: 'none' },
      ],
      { duration: POP_MS, delay: i * EACH_MS, easing: 'cubic-bezier(0.34, 1.5, 0.64, 1)', fill: 'backwards' },
    ),
  );
}
