import { describe, expect, it } from 'vitest';
import { quickLink, readQuickLink } from './quickLink';

describe('readQuickLink', () => {
  it('reads the values as typed', () => {
    expect(readQuickLink({ carbs: '45', insulin: '4,5', type: 'rapid', glucose: '142', note: 'Midi', save: '1' })).toEqual({
      carbs: '45', units: '4,5', type: 'rapid', glucose: '142', note: 'Midi', save: true,
    });
  });
  it('keeps insulin=basal as a type, not an amount', () => {
    expect(readQuickLink({ insulin: 'basal' })).toMatchObject({ units: '', type: 'basal', save: false });
  });
  it('never invents a type', () => {
    expect(readQuickLink({ insulin: '6', type: 'x' }).type).toBeUndefined();
  });
  it('round-trips a built link', () => {
    const url = new URL(quickLink('https://example.test', { carbs: 30, note: 'Goûter & thé', save: 1 }));
    expect(readQuickLink(Object.fromEntries(url.searchParams))).toMatchObject({ carbs: '30', note: 'Goûter & thé', save: true });
  });
});
