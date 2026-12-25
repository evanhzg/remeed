export type ThemePref = 'auto' | 'light' | 'dark';

/** Like the phone until light or dark is chosen (welcome screens, Réglages). */
export const validTheme = (v: unknown): ThemePref => (v === 'dark' || v === 'light' ? v : 'auto');
