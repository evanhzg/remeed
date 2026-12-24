// Barcodes: one form for each code, which stock item has it, and what a code never
// seen is: a French medicine (the official list, served by remeed itself), or a product
// of Open Food Facts and its sister sites, or a US medicine (openFDA). Pure, except `fetchProduct`.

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

/**
 * The expiry date printed in a GS1 code ("17" then YYMMDD), as the end of that day. Day 00 is
 * the end of the month. Read field by field from the start: a batch number may hold "17" too.
 */
export function expiryOf(data: string): number | undefined {
  let s = data.replace(/^\]d2|^\]C1|^\]Q3/, '').replace(new RegExp(`^${GS}`), '');
  if (!/^01\d{14}/.test(s)) return undefined;
  while (s) {
    const ai = s.slice(0, 2);
    if (ai === '17') {
      const m = /^17(\d\d)(\d\d)(\d\d)/.exec(s);
      if (!m) return undefined;
      const [y, mo, d] = [2000 + Number(m[1]), Number(m[2]), Number(m[3])];
      if (mo < 1 || mo > 12 || d > new Date(y, mo, 0).getDate()) return undefined;
      return new Date(y, d ? mo - 1 : mo, d, 23, 59).getTime();
    }
    const fixed = ai === '01' ? 16 : ai === '11' || ai === '15' ? 8 : 0;
    const end = fixed || s.indexOf(GS) + 1;
    if (!end) return undefined;
    s = s.slice(end).replace(new RegExp(`^${GS}`), '');
  }
  return undefined;
}

/** The expiry to keep when a box goes in: the soonest, but a box that is used up or out of date no longer counts. */
export const expiryAfter = (item: Pick<Item, 'qty' | 'expiresAt'>, box: number, now: number) => (item.qty <= 0 || !item.expiresAt || item.expiresAt < now ? box : Math.min(item.expiresAt, box));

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

export type PackUnit = 'tablet' | 'capsule' | 'suppository' | 'lozenge' | 'gum' | 'ovule' | 'lyophilisate' | 'film' | 'pen' | 'cartridge' | 'syringe' | 'ampoule' | 'vial' | 'sachet' | 'dose' | 'patch' | 'tube';

export type Product = {
  name: string;
  brand?: string;
  quantity?: string;
  from: 'medicines' | 'open' | 'fda';
  /** What one box holds. */
  pack?: { n: number; unit: PackUnit };
  insulin?: { kind: 'rapid' | 'basal'; units?: number };
};

/** One entry of public/medicines (see scripts/medicines.js). */
export function productFromMedicine(row: unknown): Product | undefined {
  if (!Array.isArray(row) || typeof row[0] !== 'string' || !row[0]) return undefined;
  const [name, n, unit, kind, units] = row;
  return {
    name,
    from: 'medicines',
    ...(typeof n === 'number' && typeof unit === 'string' ? { pack: { n, unit: unit as PackUnit } } : {}),
    ...(kind === 'rapid' || kind === 'basal' ? { insulin: { kind, ...(typeof units === 'number' ? { units } : {}) } } : {}),
  };
}

/** French medicine codes. They are looked up at remeed only, and never sent elsewhere. */
export const isFrenchMedicine = (code: string) => /^3400\d{9}$/.test(code);
/** US medicine boxes: a UPC that starts with 3. */
export const isUsMedicine = (code: string) => /^03\d{11}$/.test(code);

export function productFromFda(json: unknown): Product | undefined {
  const f = (json as { results?: { openfda?: { brand_name?: string[]; generic_name?: string[] } }[] })?.results?.[0]?.openfda;
  const name = (f?.brand_name?.[0] || f?.generic_name?.[0] || '').trim();
  return name ? { name: name.slice(0, 80), from: 'fda' } : undefined;
}

type OffProduct = { product_name?: string; product_name_fr?: string; product_name_en?: string; generic_name?: string; brands?: string; quantity?: string };

/** The name to write on a list: the product's name in the person's language, with its brand when the name lacks it. */
export function productFromOff(p: OffProduct | undefined, fr: boolean): Product | undefined {
  if (!p) return undefined;
  const name = ((fr ? p.product_name_fr : p.product_name_en) || p.product_name || p.generic_name || '').trim();
  const brand = p.brands?.split(',')[0]?.trim() || undefined;
  if (!name && !brand) return undefined;
  const full = !name ? brand! : brand && !name.toLowerCase().includes(brand.toLowerCase()) ? `${name} ${brand}` : name;
  return { name: full.replace(/\s+/g, ' ').slice(0, 80), brand, quantity: p.quantity?.trim() || undefined, from: 'open' };
}

export const OFF_ORIGIN = 'https://world.openfoodfacts.org';
export const FDA_ORIGIN = 'https://api.fda.gov';

/** JSON, or undefined when it is not there, the network fails, or it takes more than 6 seconds. */
async function getJson(url: string): Promise<unknown> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 6000);
  try {
    const res = await fetch(url, { signal: ctrl.signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
    return res.ok ? await res.json() : undefined;
  } catch {
    return undefined;
  } finally {
    clearTimeout(timer);
  }
}

/** Beside the page on the web; the iPhone and Android app has no site of its own. */
const home = () => (typeof navigator !== 'undefined' && navigator.product === 'ReactNative' ? 'https://remeed.fr' : '');

/** What a code is. Only the code is sent, and a French medicine's goes to nobody but remeed. */
export async function fetchProduct(code: string, fr: boolean): Promise<Product | undefined> {
  if (!/^\d{8,14}$/.test(code)) return undefined;
  if (isFrenchMedicine(code)) {
    const part = (await getJson(`${home()}/medicines/${code.slice(10, 12)}.json`)) as Record<string, unknown> | undefined;
    return productFromMedicine(part?.[code]);
  }
  if (isUsMedicine(code)) {
    const found = productFromFda(await getJson(`${FDA_ORIGIN}/drug/label.json?search=openfda.upc:%22${code}%22&limit=1`));
    if (found) return found;
  }
  // `product_type=all`: cosmetics, household and pet food too, on the sister site that has them.
  const fields = 'product_name,product_name_fr,product_name_en,generic_name,brands,quantity';
  const json = (await getJson(`${OFF_ORIGIN}/api/v2/product/${code}.json?fields=${fields}&product_type=all`)) as { status?: number; product?: OffProduct } | undefined;
  return json?.status === 1 ? productFromOff(json.product, fr) : undefined;
}
