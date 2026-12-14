import { Platform, Share } from 'react-native';
import { isIos } from './backup';
import { t } from './i18n';
import { type Resolved, toIcs } from './reminders';

export type ExportResult = 'shared' | 'opened' | 'downloaded' | 'cancelled';

/** Installed on the home screen: iOS blocks data: URLs and downloads there. */
export function isStandalone() {
  return (navigator as Navigator & { standalone?: boolean }).standalone === true || window.matchMedia?.('(display-mode: standalone)').matches;
}

/**
 * Hands an .ics to the phone's calendar.
 * iOS home-screen app: the share sheet ("Enregistrer dans Fichiers", Mail, Messages…); opening the file there offers "Ajouter tout".
 * iOS Safari: a data URL, which Safari opens as a calendar preview. Elsewhere: a download.
 * Must be called straight from a tap: the share sheet needs the user gesture.
 */
export async function exportIcs(list: Resolved[], name = 'remeed-rappels.ics'): Promise<ExportResult> {
  const ics = toIcs(list, { note: t.notAdvice });
  if (Platform.OS !== 'web') {
    const res = await Share.share({ title: name, message: ics });
    return res.action === Share.dismissedAction ? 'cancelled' : 'shared';
  }
  if (isIos()) {
    // Safari has no share whitelist, but fall back to text/plain in case text/calendar is refused: the .ics name keeps it a calendar file.
    const file = [new File([ics], name, { type: 'text/calendar' }), new File([ics], name, { type: 'text/plain' })].find((f) => navigator.canShare?.({ files: [f] }));
    if (file && (isStandalone() || !navigator.userAgent.includes('Safari'))) {
      try {
        await navigator.share({ files: [file] });
        return 'shared';
      } catch (e) {
        if ((e as Error).name === 'AbortError') return 'cancelled';
        throw e;
      }
    }
    if (!isStandalone()) {
      window.location.href = `data:text/calendar;charset=utf-8,${encodeURIComponent(ics)}`;
      return 'opened';
    }
  }
  const url = URL.createObjectURL(new Blob([ics], { type: 'text/calendar;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return 'downloaded';
}
