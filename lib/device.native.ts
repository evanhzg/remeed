import { reloadAppAsync } from 'expo';
import { setStringAsync } from 'expo-clipboard';
import { Alert, Platform, Share } from 'react-native';
import { isFr, tsb } from './i18n';
import type { Nav } from './shareLink';

export const ask = (question: string): Promise<boolean> =>
  new Promise((done) =>
    Alert.alert('remeed', question, [
      { text: tsb.cancel, style: 'cancel', onPress: () => done(false) },
      { text: isFr ? 'Continuer' : 'Continue', onPress: () => done(true) },
    ], { cancelable: true, onDismiss: () => done(false) }),
  );

export const copyText = (text: string): Promise<boolean> => setStringAsync(text).catch(() => false);

/** What sends a link to another app or copies it (lib/shareLink.ts). */
export const shareNav: Nav = {
  share: async ({ title, text, url }) => {
    // Android has one text only; an iPhone shows what the link leads to.
    const r = await Share.share(Platform.OS === 'ios' ? { message: text, url } : { title, message: `${text}\n${url}` });
    if (r.action === Share.dismissedAction) throw Object.assign(new Error('closed'), { name: 'AbortError' });
  },
  clipboard: { writeText: async (text) => void (await setStringAsync(text)) },
};

export const restart = () => void reloadAppAsync();
