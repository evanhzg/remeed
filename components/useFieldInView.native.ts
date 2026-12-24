import { type ComponentRef, type RefObject, useEffect } from 'react';
import { type ScrollView, TextInput } from 'react-native';
import { useKeyboardTop } from '@/components/useKeyboardInset.native';
import { space } from '@/constants/theme';

/**
 * The field being typed in stays above the keyboard and the pinned footer: when the keyboard
 * opens, and when the next field is chosen with it open.
 */
export function useFieldInView(scroller: RefObject<ComponentRef<typeof ScrollView> | null>, footer: number): void {
  const keyboard = useKeyboardTop();
  useEffect(() => {
    if (keyboard === null) return;
    let last: unknown = null;
    const fit = () => {
      const field = TextInput.State.currentlyFocusedInput();
      const page = scroller.current;
      if (!field || !page || field === last) return;
      last = field;
      // Where it is within what scrolls; a field of another page or sheet isn't in this one.
      const content = page.getInnerViewRef?.() as Parameters<typeof field.measureLayout>[0] | null;
      if (!content) return;
      field.measureLayout(
        content,
        (_x, top) =>
          (page.getNativeScrollRef?.() as typeof field | null)?.measureInWindow((_px, pageTop) =>
            field.measureInWindow((_wx, y, _w, height) => {
              const bottom = keyboard - footer - space.md;
              // Never past its own top: a tall field shows its start.
              const by = Math.min(y + height - bottom, y - 120);
              if (by > 0) page.scrollTo({ y: top - (y - pageTop) + by, animated: true });
            }),
          ),
        () => {},
      );
    };
    fit();
    // Tapping another field with the keyboard already open.
    const tick = setInterval(fit, 250);
    return () => clearInterval(tick);
  }, [scroller, footer, keyboard]);
}
