import Constants from 'expo-constants';
import { Platform } from 'react-native';

/** "1.4.0 (61)": worked out from git history at build time (scripts/version.js). */
export function appVersion(): string {
  // On the web the page says it (scripts/stamp-sw.js): the bundle's copy can be an older one.
  if (Platform.OS === 'web' && typeof document !== 'undefined') {
    const v = document.querySelector('meta[name="remeed-version"]')?.getAttribute('content');
    if (v) return v;
  }
  const { version, extra } = Constants.expoConfig ?? {};
  const build = (extra as { build?: number } | undefined)?.build;
  return build ? `${version ?? ''} (${build})` : (version ?? '');
}
