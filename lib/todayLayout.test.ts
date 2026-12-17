import { describe, expect, it } from 'vitest';
import { cleanLayout, DEFAULT_LAYOUT, drawnLayout, groupsOf, shownBlocks, TODAY_BLOCKS, toggleBlock, toggleTile } from './todayLayout';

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
  it('turns a block into a tile and back', () => {
    expect(toggleTile(toggleTile(DEFAULT_LAYOUT, 'stock'), 'stock')).toEqual(DEFAULT_LAYOUT);
    expect(toggleTile(DEFAULT_LAYOUT, 'stock').tiles).toEqual(['stock']);
  });
});
