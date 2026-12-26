import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform, Share } from 'react-native';
import { backupFileName, CIRCLE_DEVICE_KEY, KEY_PREFIX, LAST_EXPORT_KEY, makeBackup, OUTBOX_KEY, SHARED_LISTS_KEY, type Backup } from './backup-format';

// On web the origin is shared with other tools, so only our prefix is ours.
// Any new store named `remeed-*` is picked up automatically.
async function ownKeys(): Promise<string[]> {
  return (await AsyncStorage.getAllKeys()).filter((k) => k.startsWith(KEY_PREFIX));
}

/** Resolves to the export date, or null if the user cancelled the share sheet. */
export async function exportData(): Promise<string | null> {
  const now = new Date();
  // The circle's own device notes stay out: they hold invitation links, which open an account's doors.
  const keys = (await ownKeys()).filter((k) => k !== LAST_EXPORT_KEY && k !== CIRCLE_DEVICE_KEY && k !== OUTBOX_KEY && k !== SHARED_LISTS_KEY);
  const entries = await Promise.all(keys.map(async (k) => [k, await AsyncStorage.getItem(k)] as const));
  const json = JSON.stringify(makeBackup(entries, now), null, 2);
  const name = backupFileName(now);

  try {
    if (Platform.OS !== 'web') {
      const res = await Share.share({ title: name, message: json });
      if (res.action === Share.dismissedAction) return null;
    } else {
      await saveFile(new File([json], name, { type: 'application/json' }));
    }
  } catch (e) {
    if ((e as Error).name === 'AbortError') return null;
    throw e;
  }
  await AsyncStorage.setItem(LAST_EXPORT_KEY, now.toISOString());
  return now.toISOString();
}

/** Web only. Downloads are unreliable in an installed iOS app; the share sheet can "Save to Files". */
export async function saveFile(file: File) {
  if (isIos() && navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file] });
  else download(file);
}

function download(file: File) {
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = file.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Web only: opens the file picker and resolves with the file's text. */
export function pickFile(): Promise<string> {
  return new Promise((resolve, reject) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'application/json,.json';
    input.style.display = 'none';
    input.onchange = () => {
      const file = input.files?.[0];
      input.remove();
      if (file) file.text().then(resolve, reject);
    };
    // Kept in the DOM so iOS does not drop the change event.
    document.body.appendChild(input);
    input.click();
  });
}

export async function restoreData(backup: Backup) {
  for (const [k, v] of Object.entries(backup.keys)) await AsyncStorage.setItem(k, v);
  // Forget what was synced: the next sync then merges the restored data with
  // the account (restored records win, nothing is deleted from the cloud).
  await AsyncStorage.removeItem('remeed-sync');
}

export async function eraseData() {
  for (const k of await ownKeys()) await AsyncStorage.removeItem(k);
}

export function isIos() {
  return /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}
