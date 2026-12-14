import { useColorScheme as useColorSchemeCore } from 'react-native';
import { usePrefs } from '@/lib/prefs';

export const useColorScheme = () => {
  const coreScheme = useColorSchemeCore();
  const pref = usePrefs((s) => s.theme);
  if (pref !== 'auto') return pref;
  return coreScheme === 'dark' ? 'dark' : 'light';
};
