import { describe, expect, it } from 'vitest';
import { hiddenParts } from './diabetes';
import { capitalizeFirst } from './lists';

describe('capitalizeFirst', () => {
  it('capitalizes the first letter only', () => {
    expect(capitalizeFirst('lait demi-écrémé')).toBe('Lait demi-écrémé');
    expect(capitalizeFirst('éponges')).toBe('Éponges');
    expect(capitalizeFirst('œufs')).toBe('Œufs');
  });
  it('leaves capitals, brand spellings and numbers alone', () => {
    expect(capitalizeFirst('Lait')).toBe('Lait');
    expect(capitalizeFirst('iPhone câble')).toBe('iPhone câble');
    expect(capitalizeFirst('2 lait')).toBe('2 lait');
    expect(capitalizeFirst('')).toBe('');
  });
});

describe('hiddenParts', () => {
  it('a pump hides logging the basal by hand until something is chosen', () => {
    expect(hiddenParts({}, true)).toEqual(['basalLog']);
    expect(hiddenParts({}, false)).toEqual([]);
    expect(hiddenParts({ hidden: [] }, true)).toEqual([]);
    expect(hiddenParts({ hidden: ['chart', 'nope' as never] }, false)).toEqual(['chart']);
  });
});
