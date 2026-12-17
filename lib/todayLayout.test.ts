import { describe, expect, it } from 'vitest';
import { cleanLayout, DEFAULT_LAYOUT, shownBlocks, TODAY_BLOCKS, toggleBlock } from './todayLayout';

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
});
