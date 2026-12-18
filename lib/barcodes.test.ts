import { describe, expect, it } from 'vitest';
import { itemByCode, normalizeCode, productFromOff, validCode, withCode } from './barcodes';
import type { Item } from './predict';

describe('barcodes', () => {
  it('gives one form to a product, whatever printed its code', () => {
    expect(normalizeCode('3017620422003')).toBe('3017620422003');
    expect(normalizeCode('036000291452')).toBe('0036000291452'); // UPC-A
    expect(normalizeCode('03017620422003')).toBe('3017620422003'); // GTIN-14 with a 0
    // A medicine box's DataMatrix: GTIN, then expiry, batch, serial.
    expect(normalizeCode('0103400935955838172805311012345\u001d21ABCDEF')).toBe('3400935955838');
    expect(normalizeCode(']d20103400935955838')).toBe('3400935955838');
    expect(normalizeCode('  ABC-12 ')).toBe('ABC-12');
  });

  it('checks the last digit', () => {
    expect(validCode('3017620422003')).toBe(true);
    expect(validCode('3017620422004')).toBe(false);
    expect(validCode('96385074')).toBe(true);
    expect(validCode('123')).toBe(false);
  });

  it('finds the stock item with a code, and keeps a few codes per item', () => {
    const items = [{ id: 'a', codes: ['1'] }, { id: 'b', codes: ['2', '3'] }] as Item[];
    expect(itemByCode(items, '3')?.id).toBe('b');
    expect(itemByCode(items, '4')).toBeUndefined();
    expect(withCode(['2', '3'], '3')).toEqual(['3', '2']);
    expect(withCode(undefined, '9')).toEqual(['9']);
    expect(withCode(['1', '2', '3', '4', '5', '6', '7', '8'], '9')).toHaveLength(8);
  });

  it('names a product from Open Food Facts, in the right language, with its brand', () => {
    expect(productFromOff({ product_name: 'Nutella', product_name_fr: 'Nutella', brands: 'Ferrero,Nutella', quantity: '400 g' }, true)).toEqual({ name: 'Nutella Ferrero', brand: 'Ferrero', quantity: '400 g' });
    expect(productFromOff({ product_name_fr: 'Pâte à tartiner Nutella', brands: 'Nutella' }, true)?.name).toBe('Pâte à tartiner Nutella');
    expect(productFromOff({ product_name_en: 'Oat drink', product_name: 'Boisson avoine', brands: 'Oatly' }, false)?.name).toBe('Oat drink Oatly');
    expect(productFromOff({ brands: 'Lu' }, true)?.name).toBe('Lu');
    expect(productFromOff({}, true)).toBeUndefined();
    expect(productFromOff(undefined, true)).toBeUndefined();
  });
});
