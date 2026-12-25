// A stock or dose unit as written beside a count: "1 comprimé", "2 patches", "3 unités".
// The unit is what the person typed or what an older version stored ("comprimés", "pcs", "patchs"),
// so it is put back to one, then made plural by the app's language. Pure and unit-tested.

/** Measures and abbreviations: the same for one and for many. */
const FIXED = /^(mg|g|kg|µg|μg|mcg|ng|ml|cl|dl|l|mm|cm|u|ui|iu|%|cp|cps|cpr|gél|gel|amp|mmol|meq|gtt|comp|oz)\.?$|\.$/i;
/** Words that end in s when there is one. */
const ENDS_IN_S = /^(fois|bas|dos|pas|cas|mois|colis|bras|pois|jus|repas|vis|souris|brebis|anis|radis|tapis|lens|gas)$/i;
/** The templates' code for "pieces". */
const PIECES = /^(pcs?|pieces?|pièces?)\.?$/i;

const oneWord = (w: string) =>
  w.length < 3 || ENDS_IN_S.test(w) ? w : /^(lens|gas)es$/i.test(w) ? w.slice(0, -2) : /(ch|sh|x|ss)es$/i.test(w) ? w.slice(0, -2) : /(eaux|eux)$/i.test(w) ? w.slice(0, -1) : /[^s]s$/i.test(w) ? w.slice(0, -1) : w;

function manyWord(w: string, french: boolean): string {
  if (french) return /[sxz]$/i.test(w) ? w : /(eau|eu)$/i.test(w) ? `${w}x` : `${w}s`;
  return /(ch|sh|x|ss)$|^(lens|gas)$/i.test(w) ? `${w}es` : /s$/i.test(w) ? w : `${w}s`;
}

/** French says "0 comprimé" and "1,5 comprimé"; English says "1 tablet" and nothing else in the singular. */
export const isOne = (n: number, french: boolean) => (french ? Math.abs(n) < 2 : Math.abs(n) === 1);

export function unitWord(n: number | string, unit: string, french: boolean): string {
  const u = unit.trim();
  const count = typeof n === 'number' ? n : Number(n.replace(',', '.').replace('−', '-'));
  if (!u || !Number.isFinite(count)) return u;
  const one = isOne(count, french);
  if (PIECES.test(u)) return french ? (one ? 'unité' : 'unités') : one ? 'pc' : 'pcs';
  const words = u.split(' ');
  // A short code ("cp", "mg") or an abbreviation is left as written.
  if (FIXED.test(words[0]) || !/^\p{L}/u.test(words[0])) return u;
  // French agrees every word ("comprimés sécables"), English the last ("test strips").
  return words
    .map((w, i) => {
      if (!/^\p{L}+$/u.test(w) || (french ? /^(de|d|à|au|aux|en|pour)$/i.test(w) || words.slice(0, i).some((x) => /^(de|à|en|pour)$/i.test(x)) : i < words.length - 1)) return w;
      const base = oneWord(w);
      return one ? base : manyWord(base, french);
    })
    .join(' ');
}
