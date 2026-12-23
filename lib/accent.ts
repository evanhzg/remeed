// The custom accent and the colour maths behind it. Pure and read before
// anything draws (lib/look.ts, constants/theme.ts). Colours are made in OKLCH:
// a hue keeps its character while the lightness moves until the text reads.

export type Mode = 'light' | 'dark';

const clamp = (v: number) => Math.min(1, Math.max(0, v));
const toLinear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const fromLinear = (v: number) => (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);

export const rgb = (hex: string): [number, number, number] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
export const rgba = (hex: string, alpha: number): string => `rgba(${rgb(hex).join(', ')}, ${alpha})`;

const linearOf = (L: number, C: number, h: number) => {
  const a = C * Math.cos((h * Math.PI) / 180);
  const b = C * Math.sin((h * Math.PI) / 180);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
};

/** A screen colour from lightness, chroma and hue; a chroma the screen can't show is lowered. */
export function oklch(L: number, C: number, h: number): string {
  let c = C;
  let v = linearOf(L, c, h);
  while (c > 0.001 && v.some((x) => x < -0.0005 || x > 1.0005)) v = linearOf(L, (c -= 0.004), h);
  return `#${v.map((x) => Math.round(clamp(fromLinear(clamp(x))) * 255).toString(16).padStart(2, '0')).join('')}`;
}

/** [lightness, a, b] of a `#rrggbb` colour. */
export function oklab(hex: string): [number, number, number] {
  const [r, g, b] = rgb(hex).map((v) => toLinear(v / 255));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}

const luminance = (hex: string) => {
  const [r, g, b] = rgb(hex).map((v) => toLinear(v / 255));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
}

/* ---------- Which hues may be chosen ---------- */

// Danger, high and low glucose are reds and ambers, in range is green: an accent
// near them could be read as one of them. These arcs (OKLCH degrees) are refused.
const TAKEN: readonly (readonly [number, number])[] = [
  [2, 102],
  [118, 204],
];
const turn = (h: number) => ((h % 360) + 360) % 360;
export const hueTaken = (h: number): boolean => TAKEN.some(([from, to]) => turn(h) > from && turn(h) < to);

/** The hue itself, or the nearest one that means nothing. */
export function allowedHue(h: number): number {
  const v = turn(Math.round(h));
  const arc = TAKEN.find(([from, to]) => v > from && v < to);
  return arc ? (v - arc[0] <= arc[1] - v ? arc[0] : arc[1]) : v;
}

/** The hues offered as swatches. */
export const HUES = [115, 210, 235, 260, 285, 310, 335, 355] as const;

/* ---------- The accent family ---------- */

/** What the accent's colours are read against. */
export type Ground = { bg: string; surface: string };
export type Accent = {
  accent: string;
  accentHover: string;
  accentPress: string;
  accentSoft: string;
  accentText: string;
  metal: readonly [string, string, string];
  onAccent: string;
  shadowAccent: string;
  glowA: string;
};

/** Walks the lightness from `L` by `step` until the colour passes. */
function walk(L: number, step: number, C: number, h: number, ok: (c: string) => boolean): { L: number; hex: string } {
  let at = L;
  let hex = oklch(at, C, h);
  while (!ok(hex) && at + step > 0 && at + step < 1) hex = oklch((at += step), C, h);
  return { L: at, hex };
}

/** Every colour of the accent for one hue: 4.5:1 for text, 3:1 for controls, whatever the hue. */
export function accentFamily(hue: number, mode: Mode, ground: Ground): Accent {
  const h = allowedHue(hue);
  const reads = (on: string[], min: number) => (c: string) => on.every((o) => contrast(c, o) >= min);
  if (mode === 'light') {
    const accentSoft = oklch(0.935, 0.035, h);
    const pages = [ground.bg, ground.surface, accentSoft];
    const main = walk(0.52, -0.005, 0.16, h, reads(['#ffffff', ...pages], 4.7));
    const sheen = walk(main.L + 0.1, -0.005, 0.17, h, reads(pages, 4.6));
    return {
      accent: main.hex,
      accentHover: oklch(main.L - 0.05, 0.15, h),
      accentPress: oklch(main.L - 0.1, 0.13, h),
      accentSoft,
      accentText: main.hex,
      metal: [main.hex, sheen.hex, oklch(main.L - 0.07, 0.14, h)],
      onAccent: '#ffffff',
      shadowAccent: `0px 6px 18px -4px ${rgba(main.hex, 0.42)}`,
      glowA: rgba(sheen.hex, 0.08),
    };
  }
  const accentSoft = oklch(0.29, 0.08, h);
  const pages = [ground.bg, ground.surface, accentSoft];
  // The button keeps white text, so it can't be pale: dark enough for the text, light enough to stand out.
  const main = walk(0.72, -0.001, 0.17, h, (c) => contrast('#ffffff', c) >= 4.5);
  const text = walk(0.74, 0.005, 0.12, h, reads(pages, 4.7));
  return {
    accent: main.hex,
    accentHover: oklch(main.L - 0.04, 0.165, h),
    accentPress: oklch(main.L - 0.08, 0.15, h),
    accentSoft,
    accentText: text.hex,
    metal: [text.hex, oklch(0.94, 0.035, h), walk(text.L - 0.06, 0.005, 0.14, h, reads(pages, 4.6)).hex],
    onAccent: '#ffffff',
    shadowAccent: `0px 6px 20px -4px ${rgba(main.hex, 0.5)}`,
    glowA: rgba(main.hex, 0.15),
  };
}
