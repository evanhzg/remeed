// What Aujourd'hui shows, and in which order. Pure; the choice is the synced
// record settings/today, kept by todayStore.ts.

export const TODAY_BLOCKS = ['glucose', 'care', 'reminders', 'pharmacy', 'workout', 'goals', 'stock'] as const;
export type TodayBlock = (typeof TODAY_BLOCKS)[number];
export type TodayLayout = { order: TodayBlock[]; hidden: TodayBlock[] };

export const DEFAULT_LAYOUT: TodayLayout = { order: [...TODAY_BLOCKS], hidden: [] };

const isBlock = (b: unknown): b is TodayBlock => (TODAY_BLOCKS as readonly unknown[]).includes(b);

/** A valid layout from whatever was saved; null when there is none. A block added to the app later comes after its usual neighbour. */
export function cleanLayout(raw: unknown): TodayLayout | null {
  const r = raw as Partial<TodayLayout> | null;
  if (!r || typeof r !== 'object' || !Array.isArray(r.order)) return null;
  const order = [...new Set(r.order.filter(isBlock))];
  TODAY_BLOCKS.forEach((b, i) => {
    if (order.includes(b)) return;
    const before = [...TODAY_BLOCKS.slice(0, i)].reverse().find((x) => order.includes(x));
    order.splice(before ? order.indexOf(before) + 1 : 0, 0, b);
  });
  return { order, hidden: Array.isArray(r.hidden) ? [...new Set(r.hidden.filter(isBlock))] : [] };
}

export const toggleBlock = (l: TodayLayout, b: TodayBlock): TodayLayout => ({ ...l, hidden: l.hidden.includes(b) ? l.hidden.filter((x) => x !== b) : [...l.hidden, b] });

export const shownBlocks = (l: TodayLayout, diabetes: boolean): TodayBlock[] => l.order.filter((b) => !l.hidden.includes(b) && (b !== 'glucose' || diabetes));
