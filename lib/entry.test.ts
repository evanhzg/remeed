import { describe, expect, it } from 'vitest';
import { entryHref, keepEntry, takeEntry } from './entry';

describe('the address of a first visit', () => {
  it('keeps the query and drops the dynamic segment', () => {
    expect(entryHref('/log', { focus: 'glucose' })).toBe('/log?focus=glucose');
    expect(entryHref('/item/abc', { id: 'abc' })).toBe('/item/abc');
  });
  it('gives it back once', () => {
    keepEntry('/plan?tab=lists');
    expect(takeEntry()).toBe('/plan?tab=lists');
    expect(takeEntry()).toBeNull();
  });
  it('keeps nothing for home or an address outside the app', () => {
    keepEntry('/');
    keepEntry('//example.com');
    expect(takeEntry()).toBeNull();
  });
});
