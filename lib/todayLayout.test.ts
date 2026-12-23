import { describe, expect, it } from 'vitest';
import { chosenLayout, cleanLayout, DEFAULT_LAYOUT, drawnLayout, groupsOf, cleanLines, PRESET_SIZES, presetOf, PRESETS, setSizes, shownBlocks, sizeOf, TODAY_BLOCKS, toggleBlock } from './todayLayout';

describe('today layout', () => {
  it('shows every block by default, glucose only with diabetes', () => {
    expect(shownBlocks(DEFAULT_LAYOUT, true)).toEqual([...TODAY_BLOCKS]);
    expect(shownBlocks(DEFAULT_LAYOUT, false)).toEqual(TODAY_BLOCKS.slice(1));
  });
  it('hides and shows again, in the same place', () => {
    const off = toggleBlock(DEFAULT_LAYOUT, 'goals');
    expect(shownBlocks(off, true)).not.toContain('goals');
    expect(toggleBlock(off, 'goals')).toEqual(DEFAULT_LAYOUT);
  });
  it('cleans what was saved: nothing unknown, nothing twice, nothing lost', () => {
    expect(cleanLayout(null)).toBeNull();
    expect(cleanLayout({ order: 'x' })).toBeNull();
    const l = cleanLayout({ order: ['stock', 'zzz', 'stock', 'glucose'], hidden: ['care', 'nope'] })!;
    expect([...l.order].sort()).toEqual([...TODAY_BLOCKS].sort());
    expect(l.order.indexOf('stock')).toBeLessThan(l.order.indexOf('glucose'));
    expect(l.hidden).toEqual(['care']);
  });
  it('puts a block added later after its usual neighbour', () => {
    const l = cleanLayout({ order: ['stock', 'glucose', 'reminders', 'pharmacy', 'workout', 'goals'], hidden: [] })!;
    expect(l.order).toEqual(['stock', 'glucose', 'care', 'reminders', 'pharmacy', 'workout', 'goals']);
  });
  it('puts neighbouring tiles together, in order', () => {
    const l = cleanLayout({ order: ['stock', 'goals', 'care', 'glucose', 'reminders', 'pharmacy', 'workout'], hidden: ['pharmacy'], tiles: ['stock', 'goals', 'care', 'workout'] })!;
    expect(groupsOf(l, true)).toEqual([{ tiles: ['stock', 'goals', 'care'] }, { block: 'glucose' }, { block: 'reminders' }, { tiles: ['workout'] }]);
  });
  it('without the plan: the usual order, no tiles, and still what was hidden', () => {
    const l = cleanLayout({ order: ['stock', 'goals'], hidden: ['care'], tiles: ['stock'] })!;
    expect(drawnLayout(l, true)).toBe(l);
    expect(drawnLayout(l, false)).toEqual({ order: [...TODAY_BLOCKS], hidden: ['care'] });
  });
  it('gives a block a size, and only one', () => {
    const tile = setSizes(DEFAULT_LAYOUT, { stock: 'tile' });
    expect(tile.tiles).toEqual(['stock']);
    const line = setSizes(tile, { stock: 'line' });
    expect([line.tiles, line.lines, sizeOf(line, 'stock')]).toEqual([undefined, ['stock'], 'line']);
    expect(setSizes(line, { stock: 'card' })).toEqual(DEFAULT_LAYOUT);
  });
  it('knows its ready-made layouts, whatever the order and what is hidden', () => {
    const own = { ...DEFAULT_LAYOUT, order: [...TODAY_BLOCKS].reverse(), hidden: ['goals' as const] };
    for (const p of PRESETS) {
      const l = setSizes(own, PRESET_SIZES[p]);
      expect(presetOf(l)).toBe(p);
      expect([l.order, l.hidden]).toEqual([own.order, own.hidden]);
    }
    expect(presetOf(setSizes(DEFAULT_LAYOUT, { stock: 'line' }))).toBeNull();
  });
  it('puts neighbouring lines in one card, and draws none without the plan', () => {
    const l = setSizes(DEFAULT_LAYOUT, PRESET_SIZES.lines);
    expect(groupsOf(l, true)).toEqual([{ tiles: ['glucose'] }, { lines: TODAY_BLOCKS.slice(1) }]);
    expect(groupsOf(drawnLayout(l, false), true)).toEqual(TODAY_BLOCKS.map((block) => ({ block })));
    expect(cleanLines(['stock', 'zzz', 'stock'])).toEqual(['stock']);
    expect(cleanLines('stock')).toEqual([]);
  });
  it('starts mixed with the plan, until a size is chosen', () => {
    expect(presetOf(chosenLayout(null, undefined, true))).toBe('mix');
    expect(chosenLayout(null, undefined, false)).toEqual(DEFAULT_LAYOUT);
    // Blocks hidden before the plan stay hidden.
    expect(chosenLayout({ ...DEFAULT_LAYOUT, hidden: ['goals'] }, undefined, true).hidden).toEqual(['goals']);
    // Full cards, chosen.
    expect(presetOf(chosenLayout(DEFAULT_LAYOUT, [], true))).toBe('cards');
    // Tiles from before the lines existed.
    expect(chosenLayout({ ...DEFAULT_LAYOUT, tiles: ['stock'] }, undefined, true).tiles).toEqual(['stock']);
    expect(chosenLayout(DEFAULT_LAYOUT, ['stock'], true).lines).toEqual(['stock']);
  });
});
