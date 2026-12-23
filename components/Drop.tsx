import { useFocusEffect } from 'expo-router';
import { type ComponentType, type ReactNode, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { useReducedMotion } from '@/components/Gummy';
import { goBack, ItemIcon, usePalette } from '@/components/ui';
import { bodyAt, droplets, dropPath } from '@/lib/drop';
import { type DropFrom, InDrop, onLeave, useDrop } from '@/lib/dropStore';

const OPEN_MS = 720;
const CLOSE_MS = 480;
/** From here on, the page shows in the drop. */
const SHOWN = 0.7;
/** From here on, the page's own colour grows inside the drop. */
const INSIDE = 0.44;
/** The icon on a bubble: its size, and its middle from the edge. */
const ICON = { size: 19, x: 15.5 };

/** A page that opens as a drop when it comes from a side bubble of Today, and as usual from anywhere else. */
export function dropped<P extends object>(Page: ComponentType<P>) {
  return function Dropped(props: P) {
    // Only what was just tapped: mounted later or reloaded, it is a page like the others.
    const [from] = useState(() => (useDrop.getState().moving ? useDrop.getState().at : null));
    return from ? <Drop from={from}><Page {...props} /></Drop> : <Page {...props} />;
  };
}

function Drop({ from, children }: { from: DropFrom; children: ReactNode }) {
  const c = usePalette();
  const { width, height } = useWindowDimensions();
  const reduced = useReducedMotion();
  const [t, setT] = useState(reduced ? 1 : 0);
  const [closing, setClosing] = useState(false);
  /** Where the bubble is now, or null when it has gone meanwhile (the week, once seen). */
  const [home, setHome] = useState<number | null>(from.y);
  const leaving = useRef(false);
  const stop = useRef(() => {});

  /** Moves the drop from one end to the other. The timer ends it even if the browser draws nothing (a hidden tab). */
  const run = useCallback((to: 0 | 1, ms: number, done: () => void) => {
    stop.current();
    const start = performance.now();
    let frame = 0;
    const end = () => {
      stop.current();
      setT(to);
      done();
    };
    let first = !to;
    const step = () => {
      if (first) {
        // Today is drawn again: the column may have changed while it was covered.
        first = false;
        const box = document.querySelector(`[data-testid="${from.bubble}"]`)?.getBoundingClientRect();
        setHome(box?.height ? box.top + box.height / 2 : null);
      }
      const k = Math.min(1, (performance.now() - start) / ms);
      setT(to ? k : 1 - k);
      if (k < 1) frame = requestAnimationFrame(step);
    };
    const timer = setTimeout(end, ms + 20);
    frame = requestAnimationFrame(step);
    stop.current = () => {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
    };
  }, []);

  // In the same frame as the drop's first: the bubble never blinks.
  useLayoutEffect(() => useDrop.setState({ drawn: true }), []);
  useEffect(() => {
    const still = () => useDrop.setState({ moving: false });
    if (reduced) still();
    else run(1, OPEN_MS, still);
    return () => {
      stop.current();
      useDrop.setState({ at: null, moving: false, drawn: false });
    };
  }, []);

  useFocusEffect(
    useCallback(() => {
      const off = onLeave((go) => {
        if (leaving.current) return;
        leaving.current = true;
        if (reduced) return go();
        setClosing(true);
        useDrop.setState({ moving: true });
        run(0, CLOSE_MS, go);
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

  const moving = t < 1 || closing;
  const shown = !closing && t >= SHOWN;
  const at = { w: width, h: height, at: home ?? from.y };
  const body = bodyAt(t, at);
  const inside = Math.max(0, (t - INSIDE) / (1 - INSIDE)) ** 0.7;
  // The icon leaves with the drop, grows with it and fades.
  const ride = Math.min(1, t / 0.42);
  return (
    <InDrop.Provider value>
      <View testID="drop" style={[StyleSheet.absoluteFill, { overflow: 'hidden' }, still]}>
        {moving ? (
          <View aria-hidden style={[StyleSheet.absoluteFill, { opacity: home === null ? Math.min(1, t * 4) : 1 }]}>
            <Svg width={width} height={height} style={StyleSheet.absoluteFill}>
              <Path d={dropPath(t, at)} fill={from.color} />
              {droplets(t, at).map((d, i) => (
                <Circle key={i} cx={d.x} cy={d.y} r={d.r} fill={from.color} />
              ))}
              {inside ? <Path d={dropPath(t, at, inside)} fill={c.bg} /> : null}
            </Svg>
            {ride < 1 ? (
              <View style={{ position: 'absolute', left: body.x + (ICON.x - bodyAt(0, at).x) * (1 - ride) - ICON.size / 2, top: body.y - ICON.size / 2, opacity: 1 - ride ** 2, transform: [{ scale: 1 + 1.4 * ride }] }}>
                <ItemIcon name={from.icon} size={ICON.size} color={from.ink} />
              </View>
            ) : null}
          </View>
        ) : null}
        <View
          pointerEvents={shown ? 'auto' : 'none'}
          style={[
            { flex: 1, opacity: shown ? 1 : 0 },
            !reduced && moving ? ({ transform: shown ? 'scale(1)' : 'translateY(28px) scale(0.94)', transitionProperty: 'opacity, transform', transitionDuration: closing ? '120ms' : '260ms', transitionTimingFunction: 'cubic-bezier(0.34, 1.5, 0.64, 1)' } as object) : null,
          ]}>
          {children}
        </View>
      </View>
    </InDrop.Provider>
  );
}

/** Nothing scrolled here moves what is behind. */
const still = { overscrollBehavior: 'contain', touchAction: 'pan-y' } as object;
