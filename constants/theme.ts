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

export const font = {
  display: 'Outfit_700Bold',
  displayHeavy: 'Outfit_800ExtraBold',
  text: 'Inter_400Regular',
  textMedium: 'Inter_500Medium',
  textSemi: 'Inter_600SemiBold',
  mono: 'JetBrainsMono_400Regular',
  monoMedium: 'JetBrainsMono_500Medium',
};

/**
 * One radius per kind of thing: sm for small marks, md for controls
 * (buttons, inputs), lg for cards, xl for sheets, pill for chips, pills,
 * steppers and round icon buttons.
 */
export const radius = { sm: 8, md: 14, lg: 20, xl: 28, pill: 999 };
export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 };
export const size = { tap: 48, icon: 44, maxContent: 1100, sidebar: 232, bar: 64 };

/** Width at which the app switches to the desktop layout (sidebar + panes). */
export const DESKTOP_BREAKPOINT = 900;
