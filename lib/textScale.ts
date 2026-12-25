import { useSyncExternalStore } from 'react';
import { Platform, useWindowDimensions } from 'react-native';

// Text size on the web. Every font size is written in rem (lib/rnwUnits.js), so it follows the browser's own
// setting; the choice made in Réglages > Apparence multiplies that. A phone's native app follows the system.

export const TEXT_SIZE_KEY = 'remeed-text-size';
/** public/index.html applies the same three at boot. */
export const TEXT_SIZES = { normal: 100, large: 115, larger: 130 } as const;
export type TextSize = keyof typeof TEXT_SIZES;

const CHANGED = 'remeed-textsize';
const web = Platform.OS === 'web' && typeof window !== 'undefined';

export const textSizeOf = (saved: unknown): TextSize => (saved === 'large' || saved === 'larger' ? saved : 'normal');

export const savedTextSize = (): TextSize => textSizeOf(web ? globalThis.localStorage?.getItem(TEXT_SIZE_KEY) : null);

export function setTextSize(size: TextSize) {
  if (!web) return;
  localStorage.setItem(TEXT_SIZE_KEY, size);
  document.documentElement.style.fontSize = size === 'normal' ? '' : `${TEXT_SIZES[size]}%`;
  window.dispatchEvent(new Event(CHANGED));
}

/** How much larger than usual the text is: 1 at 16 px. */
const scaleNow = () => (web ? parseFloat(getComputedStyle(document.documentElement).fontSize) / 16 || 1 : 1);

const subscribe = (changed: () => void) => {
  if (!web) return () => undefined;
  window.addEventListener(CHANGED, changed);
  window.addEventListener('resize', changed);
  return () => {
    window.removeEventListener(CHANGED, changed);
    window.removeEventListener('resize', changed);
  };
};

export const useTextScale = () => useSyncExternalStore(subscribe, scaleNow, () => 1);

/**
 * Whether there is little room for words: a narrow window, a page zoomed in, or large text on an
 * ordinary phone. Rows then stack their controls under their text.
 */
export function useNarrow(below: number) {
  const { width } = useWindowDimensions();
  return width / useTextScale() < below;
}
