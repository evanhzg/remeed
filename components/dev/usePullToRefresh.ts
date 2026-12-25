import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';

/** How far down a finger goes, from the top of the page, to ask for a refresh. */
const PULL_PX = 90;

/** Web only (the preview is a web page): React Native Web has no pull-to-refresh of its own. */
export function usePullToRefresh(refresh: () => void) {
  const run = useRef(refresh);
  run.current = refresh;
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const atTop = (from: EventTarget | null) => {
      for (let n = from instanceof Element ? from : null; n; n = n.parentElement) if (n.scrollTop > 0) return false;
      return true;
    };
    let from: { x: number; y: number } | null = null;
    const start = (e: TouchEvent) => {
      const t = e.touches[0];
      from = e.touches.length === 1 && atTop(e.target) ? { x: t.clientX, y: t.clientY } : null;
    };
    const end = (e: TouchEvent) => {
      const t = e.changedTouches[0];
      if (from && t.clientY - from.y > PULL_PX && Math.abs(t.clientX - from.x) < t.clientY - from.y) run.current();
      from = null;
    };
    document.addEventListener('touchstart', start, { passive: true });
    document.addEventListener('touchend', end, { passive: true });
    return () => {
      document.removeEventListener('touchstart', start);
      document.removeEventListener('touchend', end);
    };
  }, []);
}
