import { Platform, Share } from 'react-native';
import { dayKey, type Entry, type Settings, toCsv } from './diabetes';

/** Everything logged, as a spreadsheet: a download on the web, the share sheet on native. */
export function exportCsv(entries: Entry[], settings: Settings) {
  const csv = toCsv(entries, settings);
  if (Platform.OS !== 'web') return void Share.share({ message: csv });
  // The BOM makes Excel read the accents correctly.
  const url = URL.createObjectURL(new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `remeed-${dayKey(new Date())}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
