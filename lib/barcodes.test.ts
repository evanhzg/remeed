import { afterEach, describe, expect, it, vi } from 'vitest';
import { insulinKind, pack, tidy, unitsPer } from '../scripts/medicines.js';
import { expiryAfter, expiryOf, fetchProduct, itemByCode, normalizeCode, productFromFda, productFromMedicine, productFromOff, validCode, withCode } from './barcodes';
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
    expect(productFromOff({ product_name: 'Nutella', product_name_fr: 'Nutella', brands: 'Ferrero,Nutella', quantity: '400 g' }, true)).toEqual({ name: 'Nutella Ferrero', brand: 'Ferrero', quantity: '400 g', from: 'open' });
    expect(productFromOff({ product_name_fr: 'Pâte à tartiner Nutella', brands: 'Nutella' }, true)?.name).toBe('Pâte à tartiner Nutella');
    expect(productFromOff({ product_name_en: 'Oat drink', product_name: 'Boisson avoine', brands: 'Oatly' }, false)?.name).toBe('Oat drink Oatly');
    expect(productFromOff({ brands: 'Lu' }, true)?.name).toBe('Lu');
    expect(productFromOff({}, true)).toBeUndefined();
    expect(productFromOff(undefined, true)).toBeUndefined();
  });
});

describe('the expiry date on a medicine box', () => {
  const day = (t?: number) => (t ? new Date(t).toLocaleDateString('fr-FR') : undefined);
  it('is read from the square code, wherever it stands', () => {
    expect(day(expiryOf('0103400935955838172805311012345\u001d21ABC'))).toBe('31/05/2028');
    expect(day(expiryOf(']d2010340093595583821A17B\u001d10L17999\u001d17290215'))).toBe('15/02/2029');
    expect(day(expiryOf('010340093595583817280200'))).toBe('29/02/2028'); // day 00: end of the month
  });
  it('is never guessed', () => {
    expect(expiryOf('3400935955838')).toBeUndefined();
    expect(expiryOf('010340093595583810LOT17280531')).toBeUndefined(); // in the batch number
    expect(expiryOf('010340093595583817281340')).toBeUndefined();
    expect(expiryOf('010340093595583817280230')).toBeUndefined();
    expect(expiryOf('0103400935955838')).toBeUndefined();
  });
  it('the soonest box counts, unless it is used up or out of date', () => {
    expect(expiryAfter({ qty: 3, expiresAt: 500 }, 900, 100)).toBe(500);
    expect(expiryAfter({ qty: 3, expiresAt: 900 }, 500, 100)).toBe(500);
    expect(expiryAfter({ qty: 0, expiresAt: 500 }, 900, 100)).toBe(900);
    expect(expiryAfter({ qty: 3, expiresAt: 50 }, 900, 100)).toBe(900);
    expect(expiryAfter({ qty: 3 }, 900, 100)).toBe(900);
  });
});

describe('the official list of medicines', () => {
  it('reads how many a box holds', () => {
    expect(pack('plaquette(s) thermoformée(s) PVC-Aluminium de 16 comprimé(s)')).toEqual({ n: 16, unit: 'tablet' });
    expect(pack('3 pilulier(s) polypropylène de 30 comprimé(s)')).toEqual({ n: 90, unit: 'tablet' });
    expect(pack('32 comprimés conditionnés en 4 plaquettes PVC de 8 comprimés')).toEqual({ n: 32, unit: 'tablet' });
    expect(pack('5 cartouche(s) en verre de 3 ml dans stylo pré-rempli')).toEqual({ n: 5, unit: 'pen' });
    expect(pack('5 cartouche(s) en verre de 3 ml')).toEqual({ n: 5, unit: 'cartridge' });
    expect(pack('1 flacon(s) en verre de 10 ml')).toEqual({ n: 1, unit: 'vial' });
  });
  it('says nothing when in doubt', () => {
    expect(pack('conditionnement multiple de 90 (3 x 30) comprimés')).toBeUndefined();
    expect(pack('plaquette(s) de 21 comprimé(s) + 7 comprimé(s)')).toBeUndefined();
    expect(pack('poche(s) polypropylène de 500 ml')).toBeUndefined();
  });
  it('keeps the strength in the name', () => {
    expect(tidy('DOLIPRANE 1000 mg, comprimé')).toBe('Doliprane 1000 mg');
    expect(tidy('XYZALINE, 5 mg, comprimé')).toBe('Xyzaline, 5 mg');
  });
  it('never calls a mixed insulin rapid or basal', () => {
    expect(insulinKind(['INSULINE ASPARTE'], 'NOVORAPID')).toBe('rapid');
    expect(insulinKind(['INSULINE GLARGINE'], 'LANTUS')).toBe('basal');
    expect(insulinKind(['INSULINE LISPRO'], 'HUMALOG MIX25 100 UI/ml')).toBeUndefined();
    expect(insulinKind(['INSULINE ASPARTE ISOPHANE BIPHASIQUE'])).toBeUndefined();
    expect(insulinKind(['INSULINE DÉGLUDEC', 'LIRAGLUTIDE'])).toBeUndefined();
    expect(unitsPer('LANTUS 100 unités/ ml', '5 cartouche(s) en verre de 3 ml')).toBe(300);
  });
  it('gives the product', () => {
    expect(productFromMedicine(['Doliprane 1000 mg', 8, 'tablet'])).toEqual({ name: 'Doliprane 1000 mg', from: 'medicines', pack: { n: 8, unit: 'tablet' } });
    expect(productFromMedicine(['Lantus', 5, 'pen', 'basal', 300])?.insulin).toEqual({ kind: 'basal', units: 300 });
    expect(productFromMedicine(undefined)).toBeUndefined();
  });
});

describe('who is asked', () => {
  afterEach(() => vi.unstubAllGlobals());
  const ask = async (code: string, answer: (url: string) => unknown = () => undefined) => {
    const urls: string[] = [];
    vi.stubGlobal('fetch', async (url: string) => (urls.push(url), { ok: !!answer(url), json: async () => answer(url) }));
    return { product: await fetchProduct(code, true), urls };
  };
  it('a French medicine is never sent out, even when the list does not have it', async () => {
    expect((await ask('3400935955838')).urls).toEqual(['/medicines/83.json']);
  });
  it('the phone app has no site of its own: it asks remeed.fr', async () => {
    vi.stubGlobal('navigator', { product: 'ReactNative' });
    expect((await ask('3400935955838')).urls).toEqual(['https://remeed.fr/medicines/83.json']);
  });
  it('US medicines: openFDA, then Open Food Facts', async () => {
    const r = await ask('0300450449108', (u) => (u.includes('fda.gov') ? { results: [{ openfda: { brand_name: ['Tylenol'] } }] } : undefined));
    expect(r.product).toEqual({ name: 'Tylenol', from: 'fda' });
    expect(r.urls).toHaveLength(1);
    expect((await ask('0300450449108')).urls).toHaveLength(2);
    expect(productFromFda({ results: [{ openfda: {} }] })).toBeUndefined();
  });
  it('the rest: Open Food Facts and its sister sites', async () => {
    expect((await ask('3600542525701')).urls).toEqual([expect.stringContaining('openfoodfacts.org/api/v2/product/3600542525701.json')]);
  });
});
