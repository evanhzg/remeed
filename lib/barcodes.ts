// Barcodes: one form for each code, which stock item has it, and a name for
// one never seen (from Open Food Facts). Pure, except `fetchProduct`.

import type { Item } from './predict';

/** Group separator (FNC1) in GS1 codes, as scanners give it. */
const GS = '\u001d';

/**
 * One form per product, whatever printed it: EAN-13 as is, UPC-A as its EAN-13
 * (a 0 in front), and the GTIN inside a GS1 DataMatrix (medicine boxes: "01" then
 * 14 digits) as its EAN-13 when it starts with 0. Anything else: trimmed.
 */
export function normalizeCode(data: string): string {
  const s = data.replace(/^\]d2|^\]C1|^\]Q3/, '').replace(new RegExp(GS, 'g'), '').trim();
  const gs1 = /^\(?01\)?(\d{14})/.exec(s);
  if (gs1) return gs1[1].startsWith('0') ? gs1[1].slice(1) : gs1[1];
  if (/^\d{12}$/.test(s)) return `0${s}`;
  if (/^0\d{13}$/.test(s)) return s.slice(1);
  return s;
}

/** EAN-8, EAN-13 and GTIN-14 check digit. */
export function validCode(code: string): boolean {
  if (!/^\d{8}$|^\d{13}$|^\d{14}$/.test(code)) return false;
  const digits = code.split('').map(Number);
  const check = digits.pop()!;
  const sum = digits.reverse().reduce((s, d, i) => s + d * (i % 2 === 0 ? 3 : 1), 0);
  return (10 - (sum % 10)) % 10 === check;
}

export const itemByCode = (items: Item[], code: string) => items.find((i) => i.codes?.includes(code));

/** The codes of an item with this one added (once, latest first, at most 8). */
export const withCode = (codes: string[] | undefined, code: string) => [code, ...(codes ?? []).filter((c) => c !== code)].slice(0, 8);

export type Product = { name: string; brand?: string; quantity?: string };

type OffProduct = { product_name?: string; product_name_fr?: string; product_name_en?: string; generic_name?: string; brands?: string; quantity?: string };

/** The name to write on a list: the product's name in the person's language, with its brand when the name lacks it. */
export function productFromOff(p: OffProduct | undefined, fr: boolean): Product | undefined {
  if (!p) return undefined;
  const name = ((fr ? p.product_name_fr : p.product_name_en) || p.product_name || p.generic_name || '').trim();
  const brand = p.brands?.split(',')[0]?.trim() || undefined;
  if (!name && !brand) return undefined;
  const full = !name ? brand! : brand && !name.toLowerCase().includes(brand.toLowerCase()) ? `${name} ${brand}` : name;
  return { name: full.replace(/\s+/g, ' ').slice(0, 80), brand, quantity: p.quantity?.trim() || undefined };
}

export const OFF_ORIGIN = 'https://world.openfoodfacts.org';

/**
 * Asks Open Food Facts for a product. Only the code is sent. Undefined when it
 * is not known, the network fails, or it takes more than 6 seconds.
 */
export async function fetchProduct(code: string, fr: boolean): Promise<Product | undefined> {
  if (!/^\d{8,14}$/.test(code)) return undefined;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 6000);
  try {
    const fields = 'product_name,product_name_fr,product_name_en,generic_name,brands,quantity';
    const res = await fetch(`${OFF_ORIGIN}/api/v2/product/${code}.json?fields=${fields}`, { signal: ctrl.signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
    if (!res.ok) return undefined;
    const json = (await res.json()) as { status?: number; product?: OffProduct };
    return json.status === 1 ? productFromOff(json.product, fr) : undefined;
  } catch {
    return undefined;
  } finally {
    clearTimeout(timer);
  }
}
