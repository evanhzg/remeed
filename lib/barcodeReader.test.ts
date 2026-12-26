import { describe, expect, it, vi } from 'vitest';

vi.mock('react-native', () => ({ Platform: { OS: 'web' } }));
const { goodConnection } = await import('./barcodeReader');

describe('fetching the barcode reader ahead', () => {
  it('waits for a network', () => expect(goodConnection(false)).toBe(false));
  it('goes ahead when the browser says nothing about the line (iPhone)', () => expect(goodConnection(true, undefined)).toBe(true));
  it('leaves a slow or metered line alone', () => {
    for (const c of [{ saveData: true }, { effectiveType: 'slow-2g' }, { effectiveType: '2g' }, { effectiveType: '3g' }]) expect(goodConnection(true, c)).toBe(false);
    expect(goodConnection(true, { effectiveType: '4g' })).toBe(true);
  });
});
