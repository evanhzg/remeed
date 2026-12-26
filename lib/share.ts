import { Platform, Share } from 'react-native';

/** Shares a text: the phone's share sheet, else the clipboard. True when it was copied. */
export async function shareText(title: string, text: string): Promise<boolean> {
  if (Platform.OS !== 'web') {
    await Share.share({ message: text });
    return false;
  }
  if (navigator.share) {
    try {
      await navigator.share({ title, text });
      return false;
    } catch (e) {
      if ((e as Error).name === 'AbortError') return false;
    }
  }
  await navigator.clipboard?.writeText(text);
  return !!navigator.clipboard;
}
