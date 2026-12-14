import { Platform, Share } from 'react-native';
import { isIos } from './backup';
import { t } from './i18n';
import { type Resolved, toIcs } from './reminders';

/** Hands an .ics to the phone's calendar: iOS Safari opens a data URL as "Add all", other browsers download it. */
export function exportIcs(list: Resolved[], name = 'remeed-rappels.ics') {
  const ics = toIcs(list, { note: t.notAdvice });
  if (Platform.OS !== 'web') {
    Share.share({ title: name, message: ics });
    return;
  }
  if (isIos()) {
    window.location.href = `data:text/calendar;charset=utf-8,${encodeURIComponent(ics)}`;
    return;
  }
  const url = URL.createObjectURL(new Blob([ics], { type: 'text/calendar;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
