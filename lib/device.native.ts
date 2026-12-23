import { reloadAppAsync } from 'expo';
import { Alert, Share } from 'react-native';
import { isFr, tsb } from './i18n';

export const ask = (question: string): Promise<boolean> =>
  new Promise((done) =>
    Alert.alert('remeed', question, [
      { text: tsb.cancel, style: 'cancel', onPress: () => done(false) },
      { text: isFr ? 'Continuer' : 'Continue', onPress: () => done(true) },
    ], { cancelable: true, onDismiss: () => done(false) }),
  );

/** The phone's share sheet, which has "Copy" in it, next to the apps to send it with. False: closed without choosing. */
export const copyText = async (text: string): Promise<boolean> => {
  const r = await Share.share({ message: text }).catch(() => null);
  return r?.action === Share.sharedAction;
};

export const restart = () => void reloadAppAsync();
