import { useColorScheme as useRNColorScheme } from 'react-native';

// The web build is a client-only SPA (web.output = "single"), so there is no
// server render to stay consistent with: follow the browser's preference.
export function useColorScheme(): 'light' | 'dark' {
  return useRNColorScheme() === 'dark' ? 'dark' : 'light';
}
