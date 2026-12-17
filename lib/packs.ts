// Boxes and packs: pure helpers, unit-tested. A box is how one item is bought;
// a pack restocks several items at once.

import type { Item } from './predict';

export type PackUnit = 'box' | 'unit';
/** `name` is kept so a line whose item was deleted can still be shown. */
export type PackLine = { itemId: string; name: string; qty: number; unit: PackUnit };
export type Pack = { id: string; name: string; lines: PackLine[] };

export type Restock = { itemId: string; delta: number; boxes?: number; /** Where it came from (history): a list or a pack. */ listId?: string; pack?: boolean };

/** Why a line adds nothing: its item is gone, or it counts boxes the item no longer has. */
export type LineProblem = 'deleted' | 'noBox';

export type ResolvedLine = { line: PackLine; item?: Item; problem?: LineProblem };

export function resolvePack(lines: PackLine[], items: Item[]): ResolvedLine[] {
  return lines.map((line) => {
    const item = items.find((i) => i.id === line.itemId);
    if (!item) return { line, problem: 'deleted' };
    if (line.unit === 'box' && !item.box) return { line, item, problem: 'noBox' };
    return { line, item };
  });
}

/** Whole units a quantity stands for; 0 when it can't be counted. */
export function lineUnits(qty: number, unit: PackUnit, item: Pick<Item, 'box'>): number {
  const n = Math.max(0, Math.floor(qty) || 0);
  return unit === 'box' ? n * (item.box?.size ?? 0) : n;
}

/** The restocks of a pack: one per line that still counts for something. */
export function packRestocks(lines: PackLine[], items: Item[]): Restock[] {
  return resolvePack(lines, items).flatMap(({ line, item, problem }) => {
    if (!item || problem) return [];
    const delta = lineUnits(line.qty, line.unit, item);
    if (!delta) return [];
    return [{ itemId: item.id, delta, ...(line.unit === 'box' ? { boxes: Math.floor(line.qty) } : {}) }];
  });
}

/** "boîte" / "boîtes", or the item's own word for its box. */
export function boxWord(label: string | undefined, n: number, words: { one: string; many: string }): string {
  if (!label) return n > 1 ? words.many : words.one;
  const l = label.toLowerCase();
  return n > 1 && !/[sxz]$/.test(l) ? `${l}s` : l;
}
