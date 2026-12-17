// What Aujourd'hui shows, and in which order. Pure; the choice is the synced
// record settings/today, kept by todayStore.ts.

export const TODAY_BLOCKS = ['glucose', 'care', 'reminders', 'pharmacy', 'workout', 'goals', 'stock'] as const;
export type TodayBlock = (typeof TODAY_BLOCKS)[number];
/** `tiles`: the blocks shown as a small tile, two to a row. */
export type TodayLayout = { order: TodayBlock[]; hidden: TodayBlock[]; tiles?: TodayBlock[] };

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
  const list = (v: unknown) => (Array.isArray(v) ? [...new Set(v.filter(isBlock))] : []);
  const tiles = list(r.tiles);
  return { order, hidden: list(r.hidden), ...(tiles.length ? { tiles } : {}) };
}

export const toggleBlock = (l: TodayLayout, b: TodayBlock): TodayLayout => ({ ...l, hidden: l.hidden.includes(b) ? l.hidden.filter((x) => x !== b) : [...l.hidden, b] });

export const shownBlocks = (l: TodayLayout, diabetes: boolean): TodayBlock[] => l.order.filter((b) => !l.hidden.includes(b) && (b !== 'glucose' || diabetes));

export function toggleTile(l: TodayLayout, b: TodayBlock): TodayLayout {
  const { tiles = [], ...rest } = l;
  const next = tiles.includes(b) ? tiles.filter((x) => x !== b) : [...tiles, b];
  return next.length ? { ...rest, tiles: next } : rest;
}

/** Order and tiles come with "remeed design"; what is hidden stays hidden for everyone. */
export const drawnLayout = (l: TodayLayout, design: boolean): TodayLayout => (design ? l : { order: [...TODAY_BLOCKS], hidden: l.hidden });

/** The page from top to bottom: a block on its own, or neighbouring tiles as one group. */
export function groupsOf(l: TodayLayout, diabetes: boolean): ({ block: TodayBlock } | { tiles: TodayBlock[] })[] {
  const out: ({ block: TodayBlock } | { tiles: TodayBlock[] })[] = [];
  for (const b of shownBlocks(l, diabetes)) {
    const last = out[out.length - 1];
    if (!l.tiles?.includes(b)) out.push({ block: b });
    else if (last && 'tiles' in last) last.tiles.push(b);
    else out.push({ tiles: [b] });
  }
  return out;
}
