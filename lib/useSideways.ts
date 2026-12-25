import { useSyncExternalStore } from 'react';
import { Platform, useWindowDimensions } from 'react-native';
import { isStandalone } from './remindersExport';

/** A phone on its side: landscape, short, touched with a finger. No tablet or desktop is all three. */
const SIDEWAYS = '(orientation: landscape) and (pointer: coarse) and (max-height: 500px)';

const web = Platform.OS === 'web' && typeof window !== 'undefined';
const subscribe = (changed: () => void) => {
  if (!web) return () => undefined;
  const watched = [window.matchMedia(SIDEWAYS), window.screen.orientation].filter(Boolean);
  watched.forEach((w) => w.addEventListener('change', changed));
  window.addEventListener('resize', changed);
  return () => {
    watched.forEach((w) => w.removeEventListener('change', changed));
    window.removeEventListener('resize', changed);
  };
};
const onItsSide = () => isStandalone() && window.matchMedia(SIDEWAYS).matches;
// The screen too: a split-screen window on an upright phone can be wider than tall, and turning would not clear it.
const sideways = () => web && onItsSide() && !window.screen.orientation?.type.startsWith('portrait');

/** The installed app on a phone held on its side. */
export const useSideways = () => useSyncExternalStore(subscribe, sideways, () => false);

/**
 * Whether the window takes the desktop layout. A large phone on its side is wide enough, but switching
 * would remount pages and lose typed text. Width and side are read together: React's own width arrives
 * later than these events, and one stale render is enough to remount.
 */
export function useWideLayout(breakpoint: number) {
  const { width } = useWindowDimensions();
  const live = useSyncExternalStore(subscribe, () => web && document.documentElement.clientWidth >= breakpoint && !onItsSide(), () => false);
  return web ? live : width >= breakpoint;
}
