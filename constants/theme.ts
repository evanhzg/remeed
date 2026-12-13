// remeed design tokens, derived from the monid.ai visual language:
// white canvas, near-black ink, one electric-blue accent, hairline borders,
// Outfit for display, Inter for text, JetBrains Mono for numbers.

export const light = {
  bg: '#ffffff',
  bgSubtle: '#fafafa',
  bgMuted: '#f5f5f5',
  ink: '#1e1e1e',
  ink2: '#4d4d4d',
  muted: '#6b6b6b',
  line: '#ebebeb',
  lineDefault: '#d6d6d6',
  lineStrong: '#8a8a8a',
  accent: '#0016d7',
  accentHover: '#0012b0',
  accentPress: '#000e8c',
  accentSoft: '#e8eafd',
  onAccent: '#ffffff',
  success: '#00784b',
  successSoft: '#e6f4ee',
  warn: '#a15c00',
  warnSoft: '#fdf1dc',
  danger: '#c4231b',
  dangerSoft: '#fde8e7',
  terminal: '#1e1e1e',
};

export const dark: typeof light = {
  bg: '#0e0e10',
  bgSubtle: '#141416',
  bgMuted: '#1b1b1e',
  ink: '#f2f2f2',
  ink2: '#c7c7c7',
  muted: '#8f8f8f',
  line: '#26262a',
  lineDefault: '#34343a',
  lineStrong: '#6b6b72',
  accent: '#4d5cff',
  accentHover: '#3d4cf0',
  accentPress: '#2f3ed9',
  accentSoft: '#1a1f4d',
  onAccent: '#ffffff',
  success: '#34d399',
  successSoft: '#0f2a20',
  warn: '#f5b547',
  warnSoft: '#2d2310',
  danger: '#ff6b61',
  dangerSoft: '#331513',
  terminal: '#000000',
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

export const radius = { sm: 4, md: 8, lg: 16, xl: 24, pill: 999 };
export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 };
export const size = { tap: 48, maxContent: 1100, sidebar: 232 };

/** Width at which the app switches to the desktop layout (sidebar + panes). */
export const DESKTOP_BREAKPOINT = 900;
