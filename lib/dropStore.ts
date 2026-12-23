import { type Href, router } from 'expo-router';
import { createContext } from 'react';
import { Platform } from 'react-native';
import { create } from 'zustand';

// A page opened from a side bubble of Today comes as a drop over it (components/Drop.tsx). It stays
// a page: the phone's back button, links and what it opens work as anywhere else.

/** `route`: its name in app/_layout.tsx. `y`: the middle of the bubble. */
export type DropFrom = { route: string; path: string; y: number; color: string };
type State = {
  /** The page open as a panel, or on its way. */
  at: DropFrom | null;
  /** While it moves, what is behind is drawn; once open, it isn't, and can't scroll. */
  moving: boolean;
};
export const useDrop = create<State>()(() => ({ at: null, moving: false }));

export function openDrop(href: string, from: Omit<DropFrom, 'path'>) {
  if (Platform.OS === 'web') useDrop.setState({ at: { ...from, path: href.split('?')[0] }, moving: true });
  router.push(href as Href);
}

/** Inside such a page: its header shows × rather than ‹. */
export const InDrop = createContext(false);

/** The panel in front goes back into its bubble before the page is left. */
let leaver: ((go: () => void) => void) | null = null;
export function onLeave(fn: (go: () => void) => void) {
  leaver = fn;
  return () => {
    if (leaver === fn) leaver = null;
  };
}
export const leaveWith = (go: () => void) => (leaver ? leaver(go) : go());
