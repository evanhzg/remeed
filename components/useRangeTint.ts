import { useEffect, useState } from 'react';
import type { Tint } from '@/components/Backdrop';
import { rangeColor } from '@/components/diabetes';
import { usePalette } from '@/components/ui';
import { useGlucoseEntries } from '@/lib/cgmStore';
import { useDesign, useDesignStore } from '@/lib/designStore';
import { useDiabetes, useDiabetesReady } from '@/lib/diabetesStore';
import { rangeTintOn } from '@/lib/look';
import { tintZone } from '@/lib/rangeTint';

/** Today's tint, when it was asked for, with the plan, by someone who follows their glucose. */
export function useRangeTint(follows: boolean): Tint | null {
  const c = usePalette();
  const plan = useDesign();
  const on = useDesignStore((s) => rangeTintOn(s.extra));
  const ready = useDiabetesReady();
  const entries = useGlucoseEntries();
  const settings = useDiabetes((s) => s.settings);
  const [, again] = useState(0);
  const zone = follows && plan && on && ready ? tintZone(entries, settings, Date.now()) : null;
  const until = zone?.until;
  // Neutral the moment the reading gets old, also on coming back to a sleeping app.
  useEffect(() => {
    if (until === undefined) return;
    const redraw = () => again((n) => n + 1);
    const timer = setTimeout(redraw, Math.max(0, until - Date.now()) + 50);
    const doc = typeof document === 'undefined' ? null : document;
    doc?.addEventListener('visibilitychange', redraw);
    return () => {
      clearTimeout(timer);
      doc?.removeEventListener('visibilitychange', redraw);
    };
  }, [until]);
  return zone ? { range: zone.range, color: rangeColor(c, zone.range) } : null;
}
