import { type Href, router } from 'expo-router';
import { createContext } from 'react';
import { Platform } from 'react-native';
import { create } from 'zustand';

// A page opened from a side bubble of Today: the bubble stretches over the screen (components/Drop.tsx),
// then the page shows on it. It stays a page: the phone's back button, links and what it opens work as anywhere else.

/** `bubble`: the test id of the one tapped. `route`: its page's name in app/_layout.tsx. `y`: its middle. `ink`: its icon's colour. */
export type DropFrom = { bubble: string; route: string; path: string; y: number; color: string; icon: string; ink: string };
type State = {
  /** The bubble that is stretched, with its page. */
  at: DropFrom | null;
  /** `covered`: it is all over the screen. `open`: its page shows, and Today is no longer drawn, so it can't scroll. */
  phase: 'opening' | 'covered' | 'open' | 'closing';
  /** The page has come: one opened from it, later, is a page like the others. */
  taken: boolean;
  /** What leaves the page, once the bubble is back in its place. */
  go: (() => void) | null;
};
export const useDrop = create<State>()(() => ({ at: null, phase: 'open', taken: false, go: null }));
export const resetDrop = () => useDrop.setState({ at: null, phase: 'open', taken: false, go: null });

export function openDrop(href: string, from: Omit<DropFrom, 'path'>, still: boolean) {
  // Tapped twice.
  if (useDrop.getState().at) return;
  if (Platform.OS !== 'web') return router.push(href as Href);
  useDrop.setState({ at: { ...from, path: href.split('?')[0] }, phase: still ? 'open' : 'opening', taken: false, go: null });
  // The bubble moves first: drawing the page would hold its first frames back.
  if (still) router.push(href as Href);
  else setTimeout(() => router.push(href as Href), 40);
}

/** Inside such a page: its header shows × rather than ‹. */
export const InDrop = createContext(false);

/** The page in front has its bubble go back before it is left. */
let leaver: ((go: () => void) => void) | null = null;
export function onLeave(fn: (go: () => void) => void) {
  leaver = fn;
  return () => {
    if (leaver === fn) leaver = null;
  };
}
export const leaveWith = (go: () => void) => (leaver ? leaver(go) : go());
