import { useColorScheme as useRNColorScheme } from 'react-native';
import { usePrefs } from '@/lib/prefs';

// The web build is a client-only SPA (web.output = "single"), so there is no
// server render to stay consistent with: the user's choice, else the browser's.
export function useColorScheme(): 'light' | 'dark' {
  const system = useRNColorScheme();
  const pref = usePrefs((s) => s.theme);
  if (pref !== 'auto') return pref;
  return system === 'dark' ? 'dark' : 'light';
}
