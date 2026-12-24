import { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import { keyboardInset } from '@/lib/keyboard';

/** Web: height of the on-screen keyboard, which covers the page instead of resizing it. */
export function useKeyboardInset() {
  const [inset, setInset] = useState(0);
  useEffect(() => {
    const vv = Platform.OS === 'web' ? window.visualViewport : null;
    if (!vv) return;
    const update = () => setInset(keyboardInset(window.innerHeight, vv));
    vv.addEventListener('resize', update);
    vv.addEventListener('scroll', update);
    // The page's own height can settle after the visual viewport's: measure again then.
    window.addEventListener('resize', update);
    update();
    return () => {
      vv.removeEventListener('resize', update);
      vv.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, []);
  return inset;
}

/** On the web the keyboard slides over the tab bar: nothing to hide. */
export const useKeyboardOpen = () => false;
