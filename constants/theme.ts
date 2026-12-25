import { accentFamily, type Mode, oklab, oklch, rgba } from '../lib/accent';
import { COLORS, DESIGN_KEY, type Look, lookOf, parseSaved, type Season, SEASONS } from '../lib/look';

// remeed design tokens.
// Light: warm paper canvas, ink-blue text, white-ish cards with soft layered
// shadows. Dark: deep ink-blue night instead of pure black. One electric-blue
// accent, one warm apricot for "done" moments. Glucose ranges keep their own
// unambiguous colours (low red, in-range green, high amber), AA on every surface.
// Outfit for display, Inter for text, JetBrains Mono for numbers.

export const light = {
  /** Page canvas (the backdrop sits on it). */
  bg: '#f6f4ef',
  bgSubtle: '#f1eee7',
  bgMuted: '#ece8df',
  /** Cards, sheets, inputs. */
  surface: '#fffefb',
  ink: '#171a2c',
  ink2: '#43475a',
  muted: '#646779',
  line: '#e7e2d7',
  lineDefault: '#d3ccbd',
  lineStrong: '#8b8577',
  accent: '#0016d7',
  accentHover: '#0012b0',
  accentPress: '#000e8c',
  accentSoft: '#e5e8fb',
  /** Accent used as text or an icon on a page or a card (AA). */
  accentText: '#0016d7',
  /** Metallic accent, base / sheen / shade: the word "design" and the broken-off piece of the logo. Readable as text (AA). */
  metal: ['#0016d7', '#2a5cf5', '#0a28b0'] as readonly [string, string, string],
  onAccent: '#ffffff',
  /** Warm secondary: done, taken, all good. Never a glucose colour. */
  warm: '#b0431b',
  warmSoft: '#fbe7da',
  /** Calm sage: already owned at home. */
  home: '#3b6652',
  homeSoft: '#e0ece4',
  success: '#00754a',
  successSoft: '#e2f2e9',
  warn: '#975400',
  warnSoft: '#fbeed6',
  danger: '#c0211a',
  dangerSoft: '#fbe5e3',
  terminal: '#171a2c',
  /** Behind a sheet. */
  scrim: 'rgba(23, 26, 44, 0.38)',
  /** Bottom bar, translucent over the content. */
  bar: 'rgba(255, 254, 251, 0.88)',
  shadowCard: '0px 1px 2px rgba(23, 26, 44, 0.04), 0px 6px 20px -8px rgba(23, 26, 44, 0.10)',
  shadowRaised: '0px 2px 6px rgba(23, 26, 44, 0.06), 0px 18px 40px -12px rgba(23, 26, 44, 0.22)',
  shadowAccent: '0px 6px 18px -4px rgba(0, 22, 215, 0.45)',
  /** Backdrop: two soft colour fields and a faint dot grid. */
  glowA: 'rgba(0, 22, 215, 0.07)',
  glowB: 'rgba(224, 105, 47, 0.08)',
  dot: 'rgba(23, 26, 44, 0.07)',
  /** Goal accents: muted, ≥ 4.5:1 on a card, ≥ 3:1 on bgMuted (progress track). */
  goal: { blue: '#4a5a9c', sage: '#557a5a', clay: '#a85a3c', plum: '#86577f', ochre: '#8a6a1c', teal: '#3a767c' },
};

export const dark: typeof light = {
  bg: '#0b0e1c',
  bgSubtle: '#10142a',
  bgMuted: '#1b2140',
  surface: '#131830',
  ink: '#eef0f8',
  ink2: '#c4c8da',
  muted: '#9095b0',
  line: '#232946',
  lineDefault: '#30375c',
  lineStrong: '#676e94',
  accent: '#4c5cff',
  accentHover: '#3d4cf0',
  accentPress: '#2f3ed9',
  accentSoft: '#1c2257',
  accentText: '#9aa4ff',
  metal: ['#6f9bff', '#dbe7ff', '#5f86ff'],
  onAccent: '#ffffff',
  warm: '#ff9c6b',
  warmSoft: '#33201a',
  home: '#8cc5ae',
  homeSoft: '#152b27',
  success: '#3ad39a',
  successSoft: '#0d2a22',
  warn: '#f5b547',
  warnSoft: '#2c2413',
  danger: '#ff6f66',
  dangerSoft: '#341619',
  terminal: '#05070f',
  scrim: 'rgba(3, 4, 12, 0.6)',
  bar: 'rgba(19, 24, 48, 0.86)',
  shadowCard: '0px 1px 0px rgba(255, 255, 255, 0.03), 0px 10px 28px -12px rgba(0, 0, 0, 0.6)',
  shadowRaised: '0px 2px 8px rgba(0, 0, 0, 0.35), 0px 24px 48px -12px rgba(0, 0, 0, 0.7)',
  shadowAccent: '0px 6px 20px -4px rgba(76, 92, 255, 0.55)',
  glowA: 'rgba(76, 92, 255, 0.16)',
  glowB: 'rgba(255, 156, 107, 0.06)',
  dot: 'rgba(238, 240, 248, 0.05)',
  goal: { blue: '#8f9be0', sage: '#8fb593', clay: '#e0957a', plum: '#c697bf', ochre: '#d6b26a', teal: '#7fbcc2' },
};

export type Palette = typeof light;

/* ---------- Looks ("remeed design") ---------- */

// Each one changes the paper, the ink and the accent. Danger, warning, success and
// the glucose colours never change: their meaning must not depend on a taste.
const paint = (base: Palette, p: Partial<Palette>): Palette => ({ ...base, ...p });

export const PALETTES: Record<Look['colors'], { light: Palette; dark: Palette }> = {
  encre: { light, dark },
  lagon: {
    light: paint(light, {
      bg: '#eff4f4', bgSubtle: '#e7eeee', bgMuted: '#dde7e7', surface: '#fbfefe', ink: '#10272b', ink2: '#37494d', muted: '#586a6e',
      line: '#d9e4e4', lineDefault: '#c0cfd0', lineStrong: '#778b8e',
      accent: '#005f73', accentHover: '#004f60', accentPress: '#003f4d', accentSoft: '#d8ecf0', accentText: '#005f73', metal: ['#005f73', '#007a92', '#004c5c'],
      scrim: 'rgba(16, 39, 43, 0.38)', bar: 'rgba(251, 254, 254, 0.88)', terminal: '#10272b',
      shadowAccent: '0px 6px 18px -4px rgba(0, 95, 115, 0.42)', glowA: 'rgba(0, 128, 150, 0.10)', glowB: 'rgba(120, 170, 120, 0.10)', dot: 'rgba(16, 39, 43, 0.07)',
    }),
    dark: paint(dark, {
      bg: '#06161a', bgSubtle: '#0a1f24', bgMuted: '#143038', surface: '#0d242a', ink: '#e8f4f5', ink2: '#bdd0d3', muted: '#86a0a5',
      line: '#1a3a42', lineDefault: '#265059', lineStrong: '#5d868e',
      accent: '#007a91', accentHover: '#006d82', accentPress: '#005e70', accentSoft: '#0c3b46', accentText: '#6fd3e6', metal: ['#6fd3e6', '#d8f7fd', '#45b4cb'],
      scrim: 'rgba(1, 9, 11, 0.6)', bar: 'rgba(13, 36, 42, 0.86)', terminal: '#030c0e',
      shadowAccent: '0px 6px 20px -4px rgba(0, 150, 178, 0.45)', glowA: 'rgba(0, 160, 190, 0.15)', glowB: 'rgba(120, 190, 140, 0.06)', dot: 'rgba(232, 244, 245, 0.05)',
    }),
  },
  prune: {
    light: paint(light, {
      bg: '#f7f2f5', bgSubtle: '#f2eaef', bgMuted: '#ebe0e7', surface: '#fffcfe', ink: '#2a1526', ink2: '#523a4d', muted: '#735d6e',
      line: '#e9dce4', lineDefault: '#d6c4cf', lineStrong: '#927c8b',
      accent: '#84216b', accentHover: '#701a5a', accentPress: '#5b1449', accentSoft: '#f6e1f0', accentText: '#84216b', metal: ['#84216b', '#b03c92', '#6a1755'],
      scrim: 'rgba(42, 21, 38, 0.38)', bar: 'rgba(255, 252, 254, 0.88)', terminal: '#2a1526',
      shadowAccent: '0px 6px 18px -4px rgba(132, 33, 107, 0.42)', glowA: 'rgba(160, 40, 130, 0.08)', glowB: 'rgba(224, 130, 90, 0.08)', dot: 'rgba(42, 21, 38, 0.07)',
    }),
    dark: paint(dark, {
      bg: '#170a15', bgSubtle: '#1f0f1c', bgMuted: '#351c30', surface: '#251422', ink: '#f7ecf4', ink2: '#d8c3d2', muted: '#ab90a3',
      line: '#3d2337', lineDefault: '#56354e', lineStrong: '#8b6a81',
      accent: '#a8358b', accentHover: '#962c7b', accentPress: '#82246a', accentSoft: '#461a3b', accentText: '#f09bd8', metal: ['#f09bd8', '#ffe2f6', '#d672b9'],
      scrim: 'rgba(10, 3, 9, 0.6)', bar: 'rgba(37, 20, 34, 0.86)', terminal: '#0c050b',
      shadowAccent: '0px 6px 20px -4px rgba(190, 70, 160, 0.45)', glowA: 'rgba(190, 70, 160, 0.15)', glowB: 'rgba(255, 156, 107, 0.06)', dot: 'rgba(247, 236, 244, 0.05)',
    }),
  },
  argile: {
    light: paint(light, {
      bg: '#f5efe6', bgSubtle: '#efe7da', bgMuted: '#e7ddcc', surface: '#fffaf2', ink: '#2c2018', ink2: '#54453a', muted: '#6f5f52',
      line: '#e6dac8', lineDefault: '#d2c2ac', lineStrong: '#8f7d69',
      accent: '#6d3f1f', accentHover: '#5c3418', accentPress: '#4a2912', accentSoft: '#f2e2cf', accentText: '#6d3f1f', metal: ['#6d3f1f', '#96592e', '#572f14'],
      scrim: 'rgba(44, 32, 24, 0.38)', bar: 'rgba(255, 250, 242, 0.88)', terminal: '#2c2018',
      shadowAccent: '0px 6px 18px -4px rgba(109, 63, 31, 0.42)', glowA: 'rgba(150, 90, 40, 0.10)', glowB: 'rgba(90, 120, 70, 0.08)', dot: 'rgba(44, 32, 24, 0.07)',
    }),
    dark: paint(dark, {
      bg: '#16100b', bgSubtle: '#1e1610', bgMuted: '#34281e', surface: '#241b14', ink: '#f6eee5', ink2: '#d6c7b8', muted: '#a8968a',
      line: '#3a2d22', lineDefault: '#524132', lineStrong: '#89745f',
      accent: '#94592f', accentHover: '#834e28', accentPress: '#704121', accentSoft: '#43291a', accentText: '#eab88f', metal: ['#eab88f', '#ffecd9', '#cf9768'],
      scrim: 'rgba(8, 5, 3, 0.6)', bar: 'rgba(36, 27, 20, 0.86)', terminal: '#0b0805',
      shadowAccent: '0px 6px 20px -4px rgba(170, 105, 60, 0.45)', glowA: 'rgba(190, 120, 70, 0.14)', glowB: 'rgba(140, 170, 110, 0.05)', dot: 'rgba(246, 238, 229, 0.05)',
    }),
  },
  // Black and white; by night a true black, which saves an OLED screen's battery.
  graphite: {
    light: paint(light, {
      bg: '#f4f4f5', bgSubtle: '#eeeeef', bgMuted: '#e4e4e6', surface: '#ffffff', ink: '#141416', ink2: '#3f3f45', muted: '#626269',
      line: '#e2e2e5', lineDefault: '#cbcbd0', lineStrong: '#82828a',
      accent: '#1c1c20', accentHover: '#303036', accentPress: '#000000', accentSoft: '#e6e6e9', accentText: '#1c1c20', metal: ['#1c1c20', '#66666f', '#2c2c32'],
      scrim: 'rgba(20, 20, 22, 0.4)', bar: 'rgba(255, 255, 255, 0.88)', terminal: '#141416',
      shadowAccent: '0px 6px 18px -6px rgba(20, 20, 22, 0.45)', glowA: 'rgba(20, 20, 22, 0.03)', glowB: 'rgba(20, 20, 22, 0.02)', dot: 'rgba(20, 20, 22, 0.07)',
    }),
    dark: paint(dark, {
      bg: '#000000', bgSubtle: '#0c0c0e', bgMuted: '#242428', surface: '#121214', ink: '#f4f4f5', ink2: '#cdcdd2', muted: '#9a9aa2',
      line: '#26262a', lineDefault: '#3a3a40', lineStrong: '#75757e',
      accent: '#ececee', accentHover: '#dcdce0', accentPress: '#c8c8ce', accentSoft: '#2b2b30', accentText: '#ececee', metal: ['#c4c4cd', '#ffffff', '#a4a4af'], onAccent: '#141416',
      scrim: 'rgba(0, 0, 0, 0.65)', bar: 'rgba(18, 18, 20, 0.86)', terminal: '#000000',
      shadowAccent: '0px 6px 20px -6px rgba(255, 255, 255, 0.18)', glowA: 'rgba(255, 255, 255, 0.04)', glowB: 'rgba(255, 255, 255, 0.02)', dot: 'rgba(255, 255, 255, 0.05)',
    }),
  },
};

// The four seasons: the usual paper and ink turned towards the season's light
// (same lightness, so the text reads the same), and an accent of its own.
const SEASON_HUES: Record<Season, { paper: number; accent: number }> = {
  printemps: { paper: 135, accent: 315 },
  ete: { paper: 85, accent: 245 },
  automne: { paper: 55, accent: 350 },
  hiver: { paper: 240, accent: 222 },
};
const PAPER = ['bg', 'bgSubtle', 'bgMuted', 'surface'] as const;
const INK = ['ink', 'ink2', 'muted'] as const;
const LINES = ['line', 'lineDefault', 'lineStrong'] as const;

function seasonPalette(season: Season, mode: Mode): Palette {
  const base = mode === 'light' ? light : dark;
  const { paper, accent } = SEASON_HUES[season];
  const turned = (keys: readonly (typeof PAPER | typeof INK | typeof LINES)[number][], chroma: number) =>
    Object.fromEntries(keys.map((k) => [k, oklch(oklab(base[k])[0] - (k === 'muted' && mode === 'light' ? 0.02 : 0), chroma, paper)])) as Partial<Palette>;
  const p = paint(base, { ...turned(PAPER, mode === 'light' ? 0.017 : 0.022), ...turned(INK, mode === 'light' ? 0.028 : 0.018), ...turned(LINES, 0.028) });
  return paint(p, {
    ...accentFamily(accent, mode, p),
    bar: rgba(p.surface, 0.87),
    scrim: mode === 'light' ? rgba(p.ink, 0.38) : base.scrim,
    dot: rgba(p.ink, mode === 'light' ? 0.07 : 0.05),
    glowB: rgba(oklch(0.75, 0.12, paper), mode === 'light' ? 0.12 : 0.07),
  });
}

const drawn = new Map<string, Palette>();
/** The palette of a paint (lib/look.ts `paintOf`): a colour set or a season, then maybe a custom hue. */
export function paletteOf(key: string, mode: Mode): Palette {
  const at = `${key} ${mode}`;
  let p = drawn.get(at);
  if (!p) {
    const [name, hue] = key.split(':');
    const base = SEASONS.includes(name as Season) ? seasonPalette(name as Season, mode) : PALETTES[COLORS.includes(name as Look['colors']) ? (name as Look['colors']) : 'encre'][mode];
    p = hue === undefined || !Number.isFinite(Number(hue)) ? base : paint(base, accentFamily(Number(hue), mode, base));
    drawn.set(at, p);
  }
  return p;
}
/** The season a paint draws, for its ground; null for a colour set. */
export const seasonDrawn = (key: string): Season | null => SEASONS.find((s) => key.split(':')[0] === s) ?? null;

// Titles and corners sit in style sheets built once, so they are read here, at launch.
const launch = lookOf(parseSaved(globalThis.localStorage?.getItem?.(DESIGN_KEY)), Date.now());
/** The titles and corners this launch was drawn with. */
export const LAUNCH_LOOK = launch;

export const TITLE_FONTS: Record<Look['titles'], { display: string; displayHeavy: string }> = {
  ronds: { display: 'Outfit_700Bold', displayHeavy: 'Outfit_800ExtraBold' },
  sobres: { display: 'Inter_600SemiBold', displayHeavy: 'Inter_600SemiBold' },
  machine: { display: 'JetBrainsMono_500Medium', displayHeavy: 'JetBrainsMono_500Medium' },
};

// On the web, what to draw with until ours has arrived (or if it never does): not the browser's serif.
const or = (name: string, then = 'system-ui, -apple-system, sans-serif') => (typeof document === 'undefined' ? name : `${name}, ${then}`);
const titles = TITLE_FONTS[launch.titles];

export const font = {
  display: or(titles.display),
  displayHeavy: or(titles.displayHeavy),
  text: or('Inter_400Regular'),
  textMedium: or('Inter_500Medium'),
  textSemi: or('Inter_600SemiBold'),
  mono: or('JetBrainsMono_400Regular', 'ui-monospace, monospace'),
  monoMedium: or('JetBrainsMono_500Medium', 'ui-monospace, monospace'),
};

/**
 * One radius per kind of thing: sm for small marks, md for controls
 * (buttons, inputs), lg for cards, xl for sheets, pill for chips, pills,
 * steppers and round icon buttons.
 */
export const RADII: Record<Look['corners'], { sm: number; md: number; lg: number; xl: number; pill: number }> = {
  doux: { sm: 8, md: 14, lg: 20, xl: 28, pill: 999 },
  nets: { sm: 3, md: 5, lg: 6, xl: 10, pill: 999 },
};
export const radius = RADII[launch.corners];
export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 };
export const size = { tap: 48, icon: 44, maxContent: 1100, wideContent: 1400, sidebar: 232, bar: 64 };

/** Width at which the app switches to the desktop layout (sidebar + panes). */
export const DESKTOP_BREAKPOINT = 900;
/** From this width (in default-size text), Today and Stock spread out instead of staying a column. */
export const WIDE_BREAKPOINT = 1400;
/** Below this width (counted in default-size text, lib/textScale.ts), rows put their controls under their words. */
export const NARROW_BREAKPOINT = 380;
/** Below this one, the tab bars show icons only: a word would be cut. */
export const TINY_BREAKPOINT = 340;
