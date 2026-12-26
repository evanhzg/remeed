/** A time written under a chart: its anchor, and the width of its words. */
export type Tick = { x: number; width: number; anchor: 'middle' | 'end' };

const left = (t: Tick) => t.x - t.width / (t.anchor === 'end' ? 1 : 2);
const right = (t: Tick) => left(t) + t.width;

/**
 * The labels that can be written without touching each other, on a narrow or zoomed screen. The
 * last one ("Now") always stays; going back in time, one that would reach the next kept one, or
 * start before the chart, is left out.
 */
export function clearTicks<T extends Tick>(ticks: T[], gap = 6): T[] {
  const kept: T[] = [];
  for (const t of [...ticks].reverse()) {
    if (!kept.length || (left(t) >= 0 && right(t) + gap <= left(kept[0]))) kept.unshift(t);
  }
  return kept;
}
