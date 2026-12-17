/**
 * "Did the form change?": a deep comparison that ignores what a person can't
 * see. Strings are trimmed, a number and its text ("5", "5,0", 5) are the same,
 * and an empty field equals a missing one.
 */
const NUMERIC = /^-?\d+(?:[.,]\d+)?$/;

export function normalize(v: unknown): unknown {
  if (v === null || v === undefined) return '';
  if (typeof v === 'number') return Number.isFinite(v) ? v : '';
  if (typeof v === 'string') {
    const s = v.trim();
    return NUMERIC.test(s) ? Number(s.replace(',', '.')) : s;
  }
  if (Array.isArray(v)) return v.map(normalize);
  if (v instanceof Date) return v.getTime();
  if (typeof v === 'object') {
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(v as object).sort()) {
      const n = normalize((v as Record<string, unknown>)[k]);
      // A key holding nothing is the same as no key.
      if (n !== '') out[k] = n;
    }
    return out;
  }
  return v;
}

function same(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => same(x, b[i]));
  if (a && b && typeof a === 'object' && typeof b === 'object' && !Array.isArray(a) && !Array.isArray(b)) {
    const ka = Object.keys(a);
    const kb = Object.keys(b);
    return ka.length === kb.length && ka.every((k) => k in b && same((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]));
  }
  return false;
}

/** True when `current` differs from `initial`, as a person would see it. */
export function isDirty(initial: unknown, current: unknown): boolean {
  return !same(normalize(initial), normalize(current));
}
