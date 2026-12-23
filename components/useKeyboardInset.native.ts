import { useSyncExternalStore } from 'react';
import { Keyboard, Platform } from 'react-native';
import { useSafeAreaFrame } from 'react-native-safe-area-context';

/** Where the on-screen keyboard starts, from the top of the screen; null without one. */
let top: number | null = null;
const readers = new Set<() => void>();
const say = (y: number | null) => {
  top = y;
  readers.forEach((r) => r());
};
const ios = Platform.OS === 'ios';
Keyboard.addListener(ios ? 'keyboardWillShow' : 'keyboardDidShow', (e) => say(e.endCoordinates.screenY));
Keyboard.addListener(ios ? 'keyboardWillHide' : 'keyboardDidHide', () => say(null));

const read = () => top;
const follow = (r: () => void) => {
  readers.add(r);
  return () => void readers.delete(r);
};
export const useKeyboardTop = () => useSyncExternalStore(follow, read);

/** Height the keyboard covers of the page. An iPhone draws it over the page; Android makes the page shorter, and then it covers nothing. */
export function useKeyboardInset() {
  const at = useKeyboardTop();
  const { y, height } = useSafeAreaFrame();
  return at === null ? 0 : Math.max(0, Math.round(y + height - at));
}

/** Typing: the tab bar leaves its place to the page. */
export const useKeyboardOpen = () => useKeyboardTop() !== null;
