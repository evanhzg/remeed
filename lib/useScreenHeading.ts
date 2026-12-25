import { useFocusEffect } from 'expo-router';
import { type RefObject, useCallback, useRef } from 'react';
import { Platform } from 'react-native';

/** The page's address when a header last came to the front: null until the first screen of the visit. */
let shownAt: string | null = null;

/** Whether something lies over this header: a sheet or a question. A screen shown as a modal holds its own. */
const covered = (header: unknown) => [...document.querySelectorAll('[aria-modal="true"]')].some((m) => !m.contains(header as Node));

/**
 * What a page of the web needs from its header: its name in the tab's title, and the focus on its
 * heading once someone has moved there (screen readers then say where they are). The first screen of a
 * visit keeps the browser's own focus, and a field that took the focus by itself keeps it.
 */
export function useScreenHeading(title: string | undefined, header: RefObject<unknown>) {
  useFocusEffect(
    useCallback(() => {
      if (Platform.OS !== 'web') return;
      document.title = title ? `${title} · remeed` : 'remeed';
      const path = window.location.pathname;
      const moved = shownAt !== null && shownAt !== path;
      shownAt = path;
      if (!moved) return;
      const id = setTimeout(() => {
        const box = header.current as HTMLElement | null;
        const heading = box?.querySelector<HTMLElement>('h1') ?? box?.closest('[data-testid="screen"]')?.querySelector<HTMLElement>('h1');
        const at = document.activeElement;
        if (!heading || (at && /^(INPUT|TEXTAREA|SELECT)$/.test(at.tagName)) || covered(box)) return;
        heading.tabIndex = -1;
        heading.focus({ preventScroll: true });
      }, 150);
      return () => clearTimeout(id);
    }, [title, header]),
  );
}

/**
 * Web: Escape does what the header's back or close button does, unless something on top of the page
 * (a sheet, a menu, a question) takes it. Acted on as the key comes up, so that a question this opens
 * does not take the same press as its "no".
 */
export function useEscape(close: () => void, header: RefObject<unknown>, on = true) {
  // The latest: screens make a new one at every render, and one of those may fall between down and up.
  const latest = useRef(close);
  latest.current = close;
  useFocusEffect(
    useCallback(() => {
      if (Platform.OS !== 'web' || !on) return;
      let press: KeyboardEvent | null = null;
      const down = (e: KeyboardEvent) => {
        if (e.key === 'Escape' && !e.repeat) press = covered(header.current) ? null : e;
      };
      const up = (e: KeyboardEvent) => {
        if (e.key !== 'Escape') return;
        const mine = press && !press.defaultPrevented;
        press = null;
        // Once this key is over: the question it may open listens for the same one.
        if (mine) setTimeout(() => latest.current());
      };
      // On the way down to the field: react-native-web's fields keep their keys from going back up.
      document.addEventListener('keydown', down, true);
      document.addEventListener('keyup', up, true);
      return () => {
        document.removeEventListener('keydown', down, true);
        document.removeEventListener('keyup', up, true);
      };
    }, [on, header]),
  );
}
