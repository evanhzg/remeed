// A colour per person on a shared goal, so everyone sees who did what.
// Each person picks one in Réglages (a preference, '#rrggbb'); here the
// preferences are turned into colours that never collide on one goal.

/** The swatches offered in Réglages: mid tones, readable on light and dark. */
export const PERSON_PALETTE = ['#4f7cdb', '#4e9a64', '#d0704a', '#a65fa0', '#c79a2a', '#2f9ba3', '#d4577a', '#6f7f99'] as const;

export type PersonColor = { id: string; pref?: string | null };

export const isColor = (s: unknown): s is string => typeof s === 'string' && /^#[0-9a-f]{6}$/.test(s);

/** Lightness steps (HSL, out of 100) between a colour and its tones. */
export const TONE_STEP = 18;

type Hsl = { h: number; s: number; l: number };

export function toHsl(hex: string): Hsl {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  if (d === 0) return { h: 0, s: 0, l: l * 100 };
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = max === r ? ((g - b) / d + (g < b ? 6 : 0)) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: h * 60, s: s * 100, l: l * 100 };
}

export function toHex({ h, s, l }: Hsl): string {
  const S = s / 100;
  const L = l / 100;
  const k = (n: number) => (n + h / 30) % 12;
  const a = S * Math.min(L, 1 - L);
  const f = (n: number) => L - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return `#${[f(0), f(8), f(4)].map((v) => Math.round(v * 255).toString(16).padStart(2, '0')).join('')}`;
}

const hueGap = (a: number, b: number) => {
  const d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
};

/** Two colours too close to tell apart: same hue family and nearly the same lightness. */
function clash(a: string, b: string): boolean {
  if (a === b) return true;
  const x = toHsl(a);
  const y = toHsl(b);
  return hueGap(x.h, y.h) < 20 && Math.abs(x.l - y.l) < TONE_STEP - 4;
}

/**
 * A clearly different tone of `base`: lightness moved by at least 18,
 * alternating lighter and darker (+18, −18, +36, −36…); then, if those are
 * all taken, by turning the hue. Never equal to or confusable with `taken`.
 */
export function toneOf(base: string, taken: readonly string[]): string {
  const b = toHsl(base);
  const free = (hex: string) => hex !== base && !taken.some((t) => clash(t, hex));
  for (let k = 1; k <= 4; k++) {
    for (const sign of [1, -1]) {
      const l = Math.min(Math.max(b.l + sign * TONE_STEP * k, 10), 92);
      if (Math.abs(l - b.l) < TONE_STEP) continue;
      const hex = toHex({ ...b, l });
      if (free(hex)) return hex;
    }
  }
  for (let turn = 1; turn < 12; turn++) {
    for (const l of [b.l, b.l + TONE_STEP, b.l - TONE_STEP]) {
      const hex = toHex({ ...b, h: (b.h + turn * 30) % 360, l: Math.min(Math.max(l, 10), 92) });
      if (free(hex)) return hex;
    }
  }
  return base;
}

/**
 * id → colour for the people of one goal. Deterministic: the order of
 * `people` never matters.
 * - The owner always gets their preference.
 * - Others with a preference keep it unless it is taken; then they get a
 *   clearly different tone of it.
 * - People without one get the first unused swatch (a tone of a swatch once
 *   the palette is used up). The owner without a preference is first in line.
 */
export function assignColors(ownerId: string, people: readonly PersonColor[], palette: readonly string[] = PERSON_PALETTE): Record<string, string> {
  // One entry per id (the smallest preference if a person is listed twice): the input order never matters.
  const sorted = [...people].sort((a, b) => a.id.localeCompare(b.id) || String(a.pref ?? '').localeCompare(String(b.pref ?? '')));
  const unique = sorted.filter((p, i) => i === 0 || sorted[i - 1].id !== p.id);
  const first = (a: PersonColor, b: PersonColor) => (a.id === ownerId ? -1 : b.id === ownerId ? 1 : a.id.localeCompare(b.id));
  const withPref = unique.filter((p) => isColor(p.pref)).sort(first);
  const without = unique.filter((p) => !isColor(p.pref)).sort(first);
  const out: Record<string, string> = {};
  const taken: string[] = [];
  const take = (id: string, hex: string) => {
    out[id] = hex;
    taken.push(hex);
  };
  for (const p of withPref) take(p.id, taken.includes(p.pref!) ? toneOf(p.pref!, taken) : p.pref!);
  without.forEach((p, i) => {
    const fresh = palette.find((c) => !taken.includes(c));
    take(p.id, fresh ?? toneOf(palette[i % palette.length], taken));
  });
  return out;
}
