// What Aujourd'hui shows, and in which order. Pure; the choice is the synced
// record settings/today, kept by todayStore.ts.

export const TODAY_BLOCKS = ['glucose', 'care', 'reminders', 'pharmacy', 'workout', 'goals', 'stock'] as const;
export type TodayBlock = (typeof TODAY_BLOCKS)[number];
/** How much room a block takes. */
export const BLOCK_SIZES = ['card', 'tile', 'line'] as const;
export type BlockSize = (typeof BLOCK_SIZES)[number];
/**
 * `tiles`: the blocks shown as a small tile, two to a row. `lines`: those shown as one line that opens in place.
 * The lines are saved in settings/look-extra (`todayLines`): an older app would erase them from settings/today.
 */
export type TodayLayout = { order: TodayBlock[]; hidden: TodayBlock[]; tiles?: TodayBlock[]; lines?: TodayBlock[] };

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

export const sizeOf = (l: TodayLayout, b: TodayBlock): BlockSize => (l.lines?.includes(b) ? 'line' : l.tiles?.includes(b) ? 'tile' : 'card');

/** The same layout with these sizes; the other blocks keep theirs. */
export function setSizes(l: TodayLayout, sizes: Partial<Record<TodayBlock, BlockSize>>): TodayLayout {
  const { tiles: _t, lines: _l, ...rest } = l;
  const of = (size: BlockSize) => TODAY_BLOCKS.filter((b) => (sizes[b] ?? sizeOf(l, b)) === size);
  const [tiles, lines] = [of('tile'), of('line')];
  return { ...rest, ...(tiles.length ? { tiles } : {}), ...(lines.length ? { lines } : {}) };
}

/** Ready-made layouts: a size for every block, whatever the order and what is hidden. */
export const PRESETS = ['cards', 'mix', 'mosaic', 'lines'] as const;
export type Preset = (typeof PRESETS)[number];
const all = (size: BlockSize) => Object.fromEntries(TODAY_BLOCKS.map((b) => [b, size])) as Record<TodayBlock, BlockSize>;
export const PRESET_SIZES: Record<Preset, Record<TodayBlock, BlockSize>> = {
  cards: all('card'),
  // What is answered every day stays open.
  mix: { ...all('tile'), glucose: 'card', care: 'card', reminders: 'card' },
  mosaic: all('tile'),
  // The glucose keeps its curve.
  lines: { ...all('line'), glucose: 'tile' },
};
/** The ready-made layout these sizes are, or null for one's own mix. */
export const presetOf = (l: TodayLayout): Preset | null => PRESETS.find((p) => TODAY_BLOCKS.every((b) => PRESET_SIZES[p][b] === sizeOf(l, b))) ?? null;

/**
 * The layout to start from: what was saved (`lines` from settings/look-extra), and with "remeed design",
 * until a size is chosen, the mixed one. Choosing writes `lines`, even empty: full cards stay a choice.
 */
export function chosenLayout(saved: TodayLayout | null, lines: unknown, design: boolean): TodayLayout {
  const layout = saved ?? DEFAULT_LAYOUT;
  if (design && !Array.isArray(lines) && !layout.tiles) return setSizes(layout, PRESET_SIZES.mix);
  const own = cleanLines(lines);
  return own.length ? { ...layout, lines: own } : layout;
}

/** What settings/look-extra holds of the layout. */
export const cleanLines = (raw: unknown): TodayBlock[] => (Array.isArray(raw) ? [...new Set(raw.filter(isBlock))] : []);

/** Order and sizes come with "remeed design"; what is hidden stays hidden for everyone. */
export const drawnLayout = (l: TodayLayout, design: boolean): TodayLayout => (design ? l : { order: [...TODAY_BLOCKS], hidden: l.hidden });

export type Group = { block: TodayBlock } | { tiles: TodayBlock[] } | { lines: TodayBlock[] };
/** The page from top to bottom: a block on its own, or neighbours of the same small size as one group. */
export function groupsOf(l: TodayLayout, diabetes: boolean): Group[] {
  const out: Group[] = [];
  for (const b of shownBlocks(l, diabetes)) {
    const size = sizeOf(l, b);
    const last = out[out.length - 1];
    if (size === 'card') out.push({ block: b });
    else if (size === 'tile') last && 'tiles' in last ? last.tiles.push(b) : out.push({ tiles: [b] });
    else if (last && 'lines' in last) last.lines.push(b);
    else out.push({ lines: [b] });
  }
  return out;
}
