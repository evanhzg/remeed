import { useCallback, useRef, useState } from 'react';
import { say } from '@/lib/announce';
import { t } from '@/lib/i18n';

/** A second tap sooner than this is the same gesture (a tremor, a double tap), not a confirmation. */
export const CONFIRM_AFTER_MS = 600;

/**
 * "Tap again to delete". `[armed, press, disarm]`: the first `press(go)` arms,
 * a later one runs `go`, one right behind the first does nothing.
 */
export function useConfirm(prompt: string = t.confirmDelete) {
  const [armed, setArmed] = useState(false);
  const since = useRef<number | null>(null);
  const disarm = useCallback(() => {
    since.current = null;
    setArmed(false);
  }, []);
  const press = (go: () => void) => {
    if (since.current === null) {
      since.current = Date.now();
      setArmed(true);
      // The button only changes its name under the finger: say what it now asks.
      say(prompt);
    } else if (Date.now() - since.current >= CONFIRM_AFTER_MS) {
      disarm();
      go();
    }
  };
  return [armed, press, disarm] as const;
}
