import AsyncStorage from '@react-native-async-storage/async-storage';
import { Appearance, Platform } from 'react-native';
import { create } from 'zustand';

export type ThemePref = 'auto' | 'light' | 'dark';

export const THEME_KEY = 'remeed-theme';
export const LANG_KEY = 'remeed-lang';

/** Light until another one is chosen (welcome screens, Réglages). */
export const validTheme = (v: string | null | undefined): ThemePref => (v === 'dark' || v === 'auto' ? v : 'light');

// Read synchronously on web so the first frame has the right colors.
const initial = validTheme(Platform.OS === 'web' ? globalThis.localStorage?.getItem(THEME_KEY) : null);

export const usePrefs = create<{ theme: ThemePref; setTheme: (t: ThemePref) => void }>((set) => ({
  theme: initial,
  setTheme: (theme) => {
    set({ theme });
    AsyncStorage.setItem(THEME_KEY, theme);
    if (Platform.OS === 'web') applyToDocument(theme);
    else applyToPhone(theme);
  },
}));

if (Platform.OS !== 'web') {
  AsyncStorage.getItem(THEME_KEY).then((v) => {
    const theme = validTheme(v);
    usePrefs.setState({ theme });
    applyToPhone(theme);
  });
}

/** The keyboard, the phone's own boxes and its navigation bar go with the app. */
function applyToPhone(theme: ThemePref) {
  Appearance.setColorScheme(theme === 'auto' ? 'unspecified' : theme);
}

/** Page background and browser chrome, outside React's reach. public/index.html does the same at boot. */
function applyToDocument(theme: ThemePref) {
  const root = document.documentElement;
  if (theme === 'auto') delete root.dataset.theme;
  else root.dataset.theme = theme;
  document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]').forEach((m) => {
    const dark = theme === 'dark' || (theme === 'auto' && m.media.includes('dark'));
    m.content = dark ? '#0b0e1c' : '#f6f4ef';
  });
}
