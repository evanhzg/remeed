import { useFocusEffect } from 'expo-router';
import { type ComponentType, type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { useReducedMotion } from '@/components/Gummy';
import { goBack, usePalette } from '@/components/ui';
import { droplets, dropPath } from '@/lib/drop';
import { InDrop, onLeave, useDrop } from '@/lib/dropStore';

const OPEN_MS = 720;
const CLOSE_MS = 480;
/** From here on, the page shows in the drop. */
const SHOWN = 0.7;
/** How far behind the bubble's colour the page's own follows. */
const BEHIND = 0.3;

/** A page that opens as a drop when it comes from a side bubble of Today, and as usual from anywhere else. */
export function dropped<P extends object>(Page: ComponentType<P>) {
  return function Dropped(props: P) {
    // Only what was just tapped: mounted later or reloaded, it is a page like the others.
    const [from] = useState(() => (useDrop.getState().moving ? useDrop.getState().at : null));
    return from ? <Drop y={from.y} color={from.color}><Page {...props} /></Drop> : <Page {...props} />;
  };
}

function Drop({ y, color, children }: { y: number; color: string; children: ReactNode }) {
  const c = usePalette();
  const { width, height } = useWindowDimensions();
  const reduced = useReducedMotion();
  const [t, setT] = useState(reduced ? 1 : 0);
  const [closing, setClosing] = useState(false);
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
    const step = () => {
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

  useEffect(() => {
    const still = () => useDrop.setState({ moving: false });
    if (reduced) still();
    else run(1, OPEN_MS, still);
    return () => {
      stop.current();
      useDrop.setState({ at: null, moving: false });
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
  return (
    <InDrop.Provider value>
      <View testID="drop" style={[StyleSheet.absoluteFill, { overflow: 'hidden' }, still]}>
        {moving ? (
          <Svg aria-hidden width={width} height={height} style={StyleSheet.absoluteFill}>
            {/* The bubble's colour first, the page's own right behind it. */}
            <Path d={dropPath(t, width, height, y)} fill={color} />
            {droplets(t, width, height, y).map((d, i) => (
              <Circle key={i} cx={d.x} cy={d.y} r={d.r} fill={color} />
            ))}
            {t > BEHIND ? <Path d={dropPath((t - BEHIND) / (1 - BEHIND), width, height, y)} fill={c.bg} /> : null}
          </Svg>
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
