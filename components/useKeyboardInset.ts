import { useEffect, useState } from 'react';
import { Platform } from 'react-native';

/** Web: height of the on-screen keyboard, which covers the page instead of resizing it. */
export function useKeyboardInset() {
  const [inset, setInset] = useState(0);
  useEffect(() => {
    const vv = Platform.OS === 'web' ? window.visualViewport : null;
    if (!vv) return;
    const update = () => {
      // Pinch zoom also shrinks the visual viewport; that is not a keyboard.
      const hidden = vv.scale > 1.01 ? 0 : window.innerHeight - vv.height - vv.offsetTop;
      setInset(Math.max(0, Math.round(hidden)));
    };
    vv.addEventListener('resize', update);
    vv.addEventListener('scroll', update);
    update();
    return () => {
      vv.removeEventListener('resize', update);
      vv.removeEventListener('scroll', update);
    };
  }, []);
  return inset;
}
