import { describe, expect, it } from 'vitest';
import { cleanTabs, DEFAULT_TABS, hiddenTabs, setSlot, suggestTabs } from './navPrefs';

describe('cleanTabs', () => {
  it('keeps a valid bar as is', () => expect(cleanTabs(['goals', 'stock', 'groceries', 'today'])).toEqual(['goals', 'stock', 'groceries', 'today']));
  it('drops unknown and repeated sections', () => expect(cleanTabs(['x', 'stock', 'stock', 'plan', 'follow', 'today'])).toEqual(['stock', 'plan', 'follow', 'today']));
  it('completes a short or broken list from the defaults', () => {
    expect(cleanTabs(undefined)).toEqual(DEFAULT_TABS);
    expect(cleanTabs(['goals'])).toEqual(['goals', 'today', 'stock', 'plan']);
  });
  it('never has more than 4', () => expect(cleanTabs(['today', 'stock', 'plan', 'follow', 'goals'])).toHaveLength(4));
});

describe('setSlot', () => {
  it('replaces the section in a slot', () => expect(setSlot(DEFAULT_TABS, 2, 'goals')).toEqual(['today', 'stock', 'goals', 'follow']));
  it('swaps when the section is already on the bar', () => expect(setSlot(DEFAULT_TABS, 0, 'follow')).toEqual(['follow', 'stock', 'plan', 'today']));
  it('does nothing when it is already there', () => expect(setSlot(DEFAULT_TABS, 1, 'stock')).toEqual(DEFAULT_TABS));
});

describe('suggestTabs', () => {
  it('keeps Aujourd\'hui first, then the picked topics in order', () => expect(suggestTabs(['goals', 'groceries'])).toEqual(['today', 'goals', 'groceries', 'stock']));
  it('merges topics that share a section', () => expect(suggestTabs(['diabetes', 'meals'])).toEqual(['today', 'follow', 'stock', 'plan']));
  it('falls back to the defaults with no topic', () => expect(suggestTabs([])).toEqual(DEFAULT_TABS));
});

describe('hiddenTabs', () => {
  it('lists what is off the bar', () => expect(hiddenTabs(DEFAULT_TABS)).toEqual(['goals', 'groceries']));
});
