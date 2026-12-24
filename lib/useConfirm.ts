import { useCallback, useRef, useState } from 'react';

/** A second tap sooner than this is the same gesture (a tremor, a double tap), not a confirmation. */
export const CONFIRM_AFTER_MS = 600;

/**
 * "Tap again to delete". `[armed, press, disarm]`: the first `press(go)` arms,
 * a later one runs `go`, one right behind the first does nothing.
 */
export function useConfirm() {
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
    } else if (Date.now() - since.current >= CONFIRM_AFTER_MS) {
      disarm();
      go();
    }
  };
  return [armed, press, disarm] as const;
}
